using System.Buffers.Binary;
using System.Text.Json.Nodes;

namespace AdsBridge;

/// <summary>
/// A large array directly in a structure that has a count member (<c>aProducts</c> and <c>nProductCount</c>): only its
/// counted entries need reading. Offsets are in bytes from the start of the structure; <c>IdOffset</c> is where an
/// entry's <c>nId</c> (4 bytes) lies in it, if it has one: then the array can be read as changes (ADR 0013). Each
/// driver describes its arrays this way from its own type system.
/// </summary>
internal sealed record CountedArray(string Name, int Offset, int ElementSize, int Capacity, int CountOffset, int CountSize, bool CountSigned, int? IdOffset)
{
    /// <summary>The count member's value in the structure's bytes, limited to the array's capacity.</summary>
    public int CountIn(ReadOnlySpan<byte> structure) => Math.Min(Capacity, Counts.Read(structure.Slice(CountOffset, CountSize), CountSigned));
}

/// <summary>How a count member's bytes are read, for every driver.</summary>
internal static class Counts
{
    /// <summary>
    /// A count of 1, 2 or 4 bytes, little-endian; negative counts are 0. Any other size is no count to cut an array
    /// by: int.MaxValue keeps the array whole.
    /// </summary>
    public static int Read(ReadOnlySpan<byte> raw, bool signed)
    {
        long value = (raw.Length, signed) switch
        {
            (1, true) => (sbyte)raw[0],
            (1, false) => raw[0],
            (2, true) => BinaryPrimitives.ReadInt16LittleEndian(raw),
            (2, false) => BinaryPrimitives.ReadUInt16LittleEndian(raw),
            (4, true) => BinaryPrimitives.ReadInt32LittleEndian(raw),
            (4, false) => BinaryPrimitives.ReadUInt32LittleEndian(raw),
            _ => int.MaxValue,
        };
        return (int)Math.Clamp(value, 0, int.MaxValue);
    }
}

/// <summary>
/// The bytes of one structure read again and again (an ADS symbol or a Logix tag), with its counted arrays read only as
/// far as needed. A product register is an array of thousands of entries of which the PLC uses only the first
/// <c>nProductCount</c>: it is read up to the count of the previous read plus a reserve for entries added since, in the
/// same read as the count itself; a count beyond that is read again (<see cref="ReadUntilCountsFit"/>). The driver
/// turns <see cref="EntriesToRead"/> into its own reads and fills <see cref="Buffer"/>.
/// </summary>
internal sealed class CountedRead
{
    private readonly int _block;
    private readonly int[] _entries;
    private readonly Dictionary<uint, byte[]>[] _previous;

    /// <param name="size">Bytes of the structure.</param>
    /// <param name="arrays">Its counted arrays.</param>
    /// <param name="block">Entries are read in multiples of this: 1 reads exactly the reserve; a driver that pays
    /// for every new count (libplctag: a tag per element count) reads in larger blocks.</param>
    public CountedRead(int size, IReadOnlyList<CountedArray> arrays, int block = 1)
    {
        Buffer = new byte[size];
        Arrays = arrays;
        _block = block;
        // The first read takes the reserve only; it learns the counts.
        _entries = arrays.Select(a => Plan(0, a.Capacity)).ToArray();
        _previous = arrays.Select(_ => new Dictionary<uint, byte[]>()).ToArray();
    }

    /// <summary>
    /// The structure's bytes, kept from read to read: a register of a few hundred KB is not allocated anew every cycle.
    /// Every byte the conversion uses is read again each time; entries beyond a count may be stale but are never used.
    /// </summary>
    public byte[] Buffer { get; }

    public IReadOnlyList<CountedArray> Arrays { get; }

    /// <summary>How many entries of counted array <paramref name="k"/> the next read takes.</summary>
    public int EntriesToRead(int k) => _entries[k];

    /// <summary>Counted array <paramref name="k"/>'s entries of the previous read, by id, for <see cref="Changes"/>.</summary>
    public Dictionary<uint, byte[]> Previous(int k) => _previous[k];

    /// <summary>Takes the counts just read into <see cref="Buffer"/>; false if one outgrew the entries read.</summary>
    public bool TakeCounts()
    {
        bool fits = true;
        for (int k = 0; k < Arrays.Count; k++)
        {
            int count = Arrays[k].CountIn(Buffer);
            if (count > _entries[k]) fits = false;
            _entries[k] = Plan(count, Arrays[k].Capacity);
        }
        return fits;
    }

    /// <summary>
    /// Reads every structure with <paramref name="readOnce"/>, again as long as a count outgrew what was read (many
    /// entries added at once). Everything is read again: reading only the missing entries later could mix two PLC
    /// cycles, with entries moved up in between.
    /// </summary>
    public static void ReadUntilCountsFit(IReadOnlyList<CountedRead> reads, Action readOnce)
    {
        for (bool fits = false; !fits;)
        {
            readOnce();
            // Every read takes its counts, also after one that did not fit.
            fits = reads.Select(r => r.TakeCounts()).ToList().TrueForAll(f => f);
        }
    }

    /// <summary>Forgets the previous entries: the next read of a changes session gives every entry.</summary>
    public void ForgetEntries()
    {
        foreach (var previous in _previous) previous.Clear();
    }

    /// <summary>Converts one entry of a register.</summary>
    public delegate JsonNode? EntryConverter(ReadOnlySpan<byte> entry);

    /// <summary>
    /// A register of entries of <paramref name="size"/> bytes as changes (ADR 0013): the ids of its first
    /// <paramref name="count"/> entries and the entries whose bytes differ from <paramref name="previous"/>, converted by
    /// <paramref name="convert"/>; <paramref name="previous"/> then holds this read's entries.
    /// </summary>
    public static JsonObject Changes(ReadOnlySpan<byte> data, int count, int size, int idOffset, Dictionary<uint, byte[]> previous, EntryConverter convert)
    {
        count = Math.Min(count, data.Length / size);
        var ids = new JsonArray();
        var changed = new JsonArray();
        var next = new Dictionary<uint, byte[]>(count);
        for (int i = 0; i < count; i++)
        {
            var entry = data.Slice(i * size, size);
            uint id = BinaryPrimitives.ReadUInt32LittleEndian(entry[idOffset..]);
            ids.Add(JsonValue.Create(id));
            if (previous.TryGetValue(id, out var before) && entry.SequenceEqual(before))
            {
                next[id] = before;
                continue;
            }
            next[id] = entry.ToArray();
            changed.Add(convert(entry));
        }
        previous.Clear();
        foreach (var (id, bytes) in next) previous[id] = bytes;
        return new JsonObject { ["$ids"] = ids, ["$changed"] = changed };
    }

    /// <summary>Entries read beyond a count, for entries added since: a quarter more plus 32, in whole blocks.</summary>
    private int Plan(int count, int capacity)
    {
        int reserve = count + count / 4 + 32;
        return Math.Min(capacity, (reserve + _block - 1) / _block * _block);
    }
}

/// <summary>
/// The changes session the gateway reads registers in (ADR 0013): a new session forgets the previous entries of every
/// structure, so its first read gives every entry.
/// </summary>
internal sealed class ChangesSession
{
    private string? _current;

    /// <summary>Enters <paramref name="session"/> before converting; null reads without changes.</summary>
    public void Enter(string? session, IEnumerable<CountedRead> all)
    {
        if (session == null || session == _current) return;
        _current = session;
        foreach (var read in all) read.ForgetEntries();
    }

    /// <summary>Leaves the session: after a reset the next one starts anew.</summary>
    public void Reset() => _current = null;
}
