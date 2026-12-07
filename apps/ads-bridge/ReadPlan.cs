using TwinCAT.TypeSystem;

namespace AdsBridge;

/// <summary>A byte range of a symbol to read.</summary>
internal readonly record struct Segment(int Offset, int Length);

/// <summary>
/// The ADS side of the counted read (<see cref="CountedRead"/>): which arrays of a symbol are counted, from TwinCAT's
/// type information, and which byte ranges of it to read for the entries the counted read asks for.
/// </summary>
internal static class ReadPlan
{
    /// <summary>Arrays smaller than this are read whole: splitting them would save less than it costs.</summary>
    public const int MinSplitBytes = 4096;

    /// <summary>Index groups whose symbols are plain memory, so a part of a symbol is read at its offset.</summary>
    private static readonly HashSet<uint> OffsetAddressable = [0x4020, 0x4040, 0xF020, 0xF021, 0xF030, 0xF031];

    /// <summary>The counted arrays of a symbol worth reading in part; none if its memory cannot be read in parts.</summary>
    public static IReadOnlyList<CountedArray> CountedArrays(uint indexGroup, IDataType? type)
    {
        while (type is IAliasType alias && alias.BaseType != null) type = alias.BaseType;
        if (!OffsetAddressable.Contains(indexGroup) || type is not IStructType structure) return [];
        var members = structure.AllMembers;
        var result = new List<CountedArray>();
        foreach (var member in members)
        {
            if (member.DataType is not IArrayType array || array.ElementType == null || member.ByteSize < MinSplitBytes) continue;
            var countName = ValueConverter.CountMemberName(member.InstanceName);
            var count = countName == null
                ? null
                : members.FirstOrDefault(m => string.Equals(m.InstanceName, countName, StringComparison.OrdinalIgnoreCase));
            if (count?.DataType == null || count.ByteSize is not (1 or 2 or 4)) continue;
            bool signed = count.DataType.Name.ToUpperInvariant() is "SINT" or "INT" or "DINT";
            result.Add(new CountedArray(member.InstanceName, member.ByteOffset, array.ElementType.ByteSize, array.Dimensions.ElementCount,
                count.ByteOffset, count.ByteSize, signed, IdOffsetOf(array.ElementType)));
        }
        return result.OrderBy(a => a.Offset).ToList();
    }

    /// <summary>Offset of an entry's <c>nId</c> member, a 4-byte integer; null for entries without one.</summary>
    private static int? IdOffsetOf(IDataType type)
    {
        while (type is IAliasType alias && alias.BaseType != null) type = alias.BaseType;
        if (type is not IStructType structure) return null;
        var id = structure.AllMembers.FirstOrDefault(m => m.InstanceName == "nId");
        return id is { ByteSize: 4 } ? id.ByteOffset : null;
    }

    /// <summary>
    /// The ranges to read of a symbol: all of it except, per counted array, the entries beyond those the counted read
    /// asks for.
    /// </summary>
    public static List<Segment> Segments(CountedRead read)
    {
        var segments = new List<Segment>();
        int size = read.Buffer.Length;
        int from = 0;
        for (int i = 0; i < read.Arrays.Count; i++)
        {
            var a = read.Arrays[i];
            int end = a.Offset + read.EntriesToRead(i) * a.ElementSize;
            if (end > from) segments.Add(new Segment(from, end - from));
            from = a.Offset + a.Capacity * a.ElementSize;
        }
        if (size > from) segments.Add(new Segment(from, size - from));
        return segments;
    }
}
