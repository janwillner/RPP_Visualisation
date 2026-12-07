using System.Buffers.Binary;
using System.Text;

namespace AdsBridge;

/// <summary>
/// CIP data types of a Logix controller as its tag listing and templates give them: a structure is
/// <c>0x8000 | template id</c>, an atomic type its type code. Layouts as libplctag returns them (core 2.7.2,
/// <c>protocols/ab/eip_cip_special.c</c>).
/// </summary>
internal static class CipType
{
    public const ushort Struct = 0x8000;
    public const ushort TemplateIdMask = 0x0FFF;
    /// <summary>A template member that is an array; its info word is then the element count.</summary>
    public const ushort MemberArray = 0x2000;
    public const byte Bool = 0xC1;

    public static bool IsStruct(ushort type) => (type & Struct) != 0;

    public static int TemplateId(ushort type) => type & TemplateIdMask;

    /// <summary>Size in bytes of an atomic type; 0 for an unknown code.</summary>
    public static int AtomicSize(ushort type) => (byte)type switch
    {
        0xC1 or 0xC2 or 0xC6 => 1,
        0xC3 or 0xC7 => 2,
        0xC4 or 0xC8 or 0xCA or 0xD3 => 4,
        0xC5 or 0xC9 or 0xCB => 8,
        _ => 0,
    };

    public static string AtomicName(ushort type) => (byte)type switch
    {
        0xC1 => "BOOL", 0xC2 => "SINT", 0xC3 => "INT", 0xC4 => "DINT", 0xC5 => "LINT", 0xC6 => "USINT",
        0xC7 => "UINT", 0xC8 => "UDINT", 0xC9 => "ULINT", 0xCA => "REAL", 0xCB => "LREAL", 0xD3 => "DWORD",
        var code => $"0x{code:X2}",
    };
}

/// <summary>One entry of a tag listing (<c>@tags</c>): a controller or program tag with its type and dimensions.</summary>
internal sealed record LogixTag(string Name, ushort SymbolType, int ElementSize, int[] Dimensions)
{
    /// <summary>The CIP type of one element, without the dimension bits.</summary>
    public ushort ElementType => (ushort)(SymbolType & 0x9FFF);

    /// <summary>
    /// Per entry: instance id (4), symbol type (2), element size (2), three dimensions (4 each), name length (2), then
    /// the name, neither zero-terminated nor padded.
    /// </summary>
    public static List<LogixTag> ParseListing(ReadOnlySpan<byte> data)
    {
        var tags = new List<LogixTag>();
        for (int offset = 0; offset + 22 <= data.Length;)
        {
            var entry = data[offset..];
            ushort type = BinaryPrimitives.ReadUInt16LittleEndian(entry[4..]);
            int elementSize = BinaryPrimitives.ReadUInt16LittleEndian(entry[6..]);
            int dimensionCount = (type >> 13) & 0x3;
            var dimensions = new int[dimensionCount];
            for (int d = 0; d < dimensionCount; d++) dimensions[d] = (int)BinaryPrimitives.ReadUInt32LittleEndian(entry[(8 + 4 * d)..]);
            int nameLength = BinaryPrimitives.ReadUInt16LittleEndian(entry[20..]);
            tags.Add(new LogixTag(Encoding.ASCII.GetString(entry.Slice(22, nameLength)), type, elementSize, dimensions));
            offset += 22 + nameLength;
        }
        return tags;
    }
}

/// <summary>A member of a structure's template. For a BOOL, <c>Info</c> is its bit in the byte at <c>Offset</c>.</summary>
internal sealed record LogixMember(string Name, ushort Type, int Info, int Offset)
{
    public bool IsArray => (Type & CipType.MemberArray) != 0;

    /// <summary>The element type, without the array flag.</summary>
    public ushort ElementType => (ushort)(Type & ~CipType.MemberArray);

    public int Count => IsArray ? Info : 1;

    public bool IsBool => !CipType.IsStruct(ElementType) && (byte)ElementType == CipType.Bool && !IsArray;

    /// <summary>The hidden SINTs that hold a structure's BOOLs (<c>ZZZZZZZZZZ...</c>) are no members of the contract.</summary>
    public bool Hidden => Name.StartsWith("ZZZZZZZZZZ", StringComparison.Ordinal) || Name.StartsWith("__", StringComparison.Ordinal);
}

/// <summary>A structure's template (<c>@udt/&lt;id&gt;</c>): its name, size and members with their offsets.</summary>
internal sealed record LogixTemplate(int Id, string Name, int Size, IReadOnlyList<LogixMember> Members)
{
    /// <summary>A Logix string type: <c>LEN</c> (DINT) and <c>DATA</c> (SINT array).</summary>
    public bool IsString =>
        Members.Count == 2 && Members[0] is { Name: "LEN", IsArray: false } len && (byte)len.ElementType == 0xC4
        && Members[1] is { Name: "DATA", IsArray: true } data && (byte)data.ElementType == 0xC2;

    public LogixMember? Member(string name) =>
        Members.FirstOrDefault(m => !m.Hidden && string.Equals(m.Name, name, StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// Header: template id (2), definition size in 32-bit words (4), structure size (4), member count (2), handle (2).
    /// Then per member its info (2), type (2) and offset (4); then <c>NAME;n...</c> and the member names, each
    /// zero-terminated.
    /// </summary>
    public static LogixTemplate Parse(ReadOnlySpan<byte> data)
    {
        int id = BinaryPrimitives.ReadUInt16LittleEndian(data);
        int size = (int)BinaryPrimitives.ReadUInt32LittleEndian(data[6..]);
        int count = BinaryPrimitives.ReadUInt16LittleEndian(data[10..]);
        int position = 14 + 8 * count;
        string name = NextString(data, ref position).Split(';')[0];
        var members = new List<LogixMember>(count);
        for (int i = 0; i < count; i++)
        {
            var m = data[(14 + 8 * i)..];
            members.Add(new LogixMember(
                NextString(data, ref position),
                BinaryPrimitives.ReadUInt16LittleEndian(m[2..]),
                BinaryPrimitives.ReadUInt16LittleEndian(m),
                (int)BinaryPrimitives.ReadUInt32LittleEndian(m[4..])));
        }
        return new LogixTemplate(id, name, size, members);
    }

    /// <summary>The zero-terminated string at <paramref name="position"/>, which then points past it.</summary>
    private static string NextString(ReadOnlySpan<byte> data, ref int position)
    {
        var rest = data[Math.Min(position, data.Length)..];
        int end = rest.IndexOf((byte)0);
        if (end < 0) end = rest.Length;
        position += end + 1;
        return Encoding.ASCII.GetString(rest[..end]);
    }
}
