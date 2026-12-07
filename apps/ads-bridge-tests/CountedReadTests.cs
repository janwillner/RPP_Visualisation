using System.Buffers.Binary;
using System.Text.Json.Nodes;

namespace AdsBridge.Tests;

/// <summary>
/// The counted read, the bridge's register policy shared by the ADS and the EtherNet/IP driver: how far a counted
/// array is read, when it is read again, and which entries a changes session reports.
/// </summary>
public class CountedReadTests
{
    /// <summary>A structure of 4 bytes count (DINT) then 100 entries of 8 bytes: a 4-byte id and 4 bytes of value.</summary>
    private static readonly CountedArray Register = new("aProducts", Offset: 8, ElementSize: 8, Capacity: 100, CountOffset: 0, CountSize: 4, CountSigned: true, IdOffset: 0);

    private static CountedRead NewRead(int block = 1) => new(8 + 8 * 100, [Register], block);

    private static void SetCount(CountedRead read, int count) => BinaryPrimitives.WriteInt32LittleEndian(read.Buffer, count);

    private static void SetEntry(CountedRead read, int index, uint id, int value)
    {
        BinaryPrimitives.WriteUInt32LittleEndian(read.Buffer.AsSpan(8 + 8 * index), id);
        BinaryPrimitives.WriteInt32LittleEndian(read.Buffer.AsSpan(12 + 8 * index), value);
    }

    [Fact]
    public void Reads_a_reserve_first_then_the_count_plus_a_quarter_and_32_in_blocks()
    {
        var exact = NewRead();
        var blocks = NewRead(block: 64);
        Assert.Equal(32, exact.EntriesToRead(0));
        Assert.Equal(64, blocks.EntriesToRead(0));

        SetCount(exact, 20);
        SetCount(blocks, 20);
        Assert.True(exact.TakeCounts());
        Assert.True(blocks.TakeCounts());

        Assert.Equal(20 + 5 + 32, exact.EntriesToRead(0));
        Assert.Equal(64, blocks.EntriesToRead(0));
    }

    [Fact]
    public void Reads_again_while_a_count_outgrew_what_was_read()
    {
        var read = NewRead();
        int reads = 0;

        CountedRead.ReadUntilCountsFit([read], () =>
        {
            reads++;
            SetCount(read, 50);
        });

        Assert.Equal(2, reads);
        Assert.Equal(50 + 12 + 32, read.EntriesToRead(0));
    }

    [Fact]
    public void Keeps_counts_within_the_capacity_and_above_zero()
    {
        var read = NewRead();
        SetCount(read, 1000);
        read.TakeCounts();
        Assert.Equal(100, read.EntriesToRead(0));
        Assert.Equal(100, Register.CountIn(read.Buffer));

        SetCount(read, -5);
        Assert.Equal(0, Register.CountIn(read.Buffer));
    }

    [Theory]
    [InlineData(new byte[] { 0xFF }, true, 0)]
    [InlineData(new byte[] { 0xFF }, false, 255)]
    [InlineData(new byte[] { 0x10, 0x27 }, false, 10000)]
    [InlineData(new byte[] { 0xFF, 0xFF, 0xFF, 0xFF }, false, int.MaxValue)]
    [InlineData(new byte[] { 1, 0, 0, 0, 0, 0, 0, 0 }, false, int.MaxValue)]
    public void Decodes_a_count_of_1_2_or_4_bytes_and_keeps_anything_else_whole(byte[] raw, bool signed, int count)
    {
        Assert.Equal(count, Counts.Read(raw, signed));
    }

    [Fact]
    public void Gives_a_register_as_changes_within_a_session_and_starts_anew_with_another()
    {
        var read = NewRead();
        var session = new ChangesSession();
        SetCount(read, 2);
        SetEntry(read, 0, 7, 70);
        SetEntry(read, 1, 8, 80);
        JsonObject Changes() =>
            CountedRead.Changes(read.Buffer.AsSpan(8, 16), 2, 8, 0, read.Previous(0), e => JsonValue.Create(BinaryPrimitives.ReadInt32LittleEndian(e[4..])));

        session.Enter("s#1", [read]);
        Assert.Equal("""{"$ids":[7,8],"$changed":[70,80]}""", Changes().ToJsonString());
        SetEntry(read, 1, 8, 81);
        session.Enter("s#1", [read]);
        Assert.Equal("""{"$ids":[7,8],"$changed":[81]}""", Changes().ToJsonString());

        session.Enter("s#2", [read]);
        Assert.Equal("""{"$ids":[7,8],"$changed":[70,81]}""", Changes().ToJsonString());
    }
}
