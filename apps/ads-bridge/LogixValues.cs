using System.Buffers.Binary;
using System.Text;
using System.Text.Json.Nodes;

namespace AdsBridge;

/// <summary>
/// Converts the bytes of a Logix tag to JSON by its templates, as <see cref="ValueConverter"/> does for ADS symbols:
/// structures become objects (without their hidden members), arrays become arrays cut to their count member, strings
/// become text, 64-bit integers decimal strings. With changes, counted arrays of entries with an <c>nId</c> become
/// <c>{"$ids", "$changed"}</c> (ADR 0013).
/// </summary>
internal sealed class LogixValues(Func<int, LogixTemplate> template)
{
    /// <summary>One value of <paramref name="type"/>; <paramref name="count"/> elements of it for an array.</summary>
    public JsonNode? Convert(ushort type, ReadOnlySpan<byte> data, int count = 0)
    {
        if (count == 0) return Scalar(type, data);
        int size = SizeOf(type);
        var array = new JsonArray();
        for (int i = 0; i < count && (i + 1) * size <= data.Length; i++) array.Add(Scalar(type, data.Slice(i * size, size)));
        return array;
    }

    /// <summary>
    /// A structure whose counted arrays may come as changes: <paramref name="registers"/> holds per array member (by
    /// name) the entries of the previous read by id, or nothing to convert it whole.
    /// </summary>
    public JsonObject Struct(LogixTemplate t, ReadOnlySpan<byte> data, IReadOnlyDictionary<string, Dictionary<uint, byte[]>>? registers = null)
    {
        var obj = new JsonObject();
        foreach (var m in t.Members)
        {
            if (m.Hidden) continue;
            if (m.IsBool)
            {
                obj[m.Name] = JsonValue.Create((data[m.Offset] >> m.Info & 1) != 0);
                continue;
            }
            int size = SizeOf(m.ElementType);
            var slice = data.Slice(m.Offset, Math.Min(m.Count * size, data.Length - m.Offset));
            if (!m.IsArray)
            {
                obj[m.Name] = Scalar(m.ElementType, slice);
                continue;
            }
            int count = Math.Min(m.Count, CountOf(t, m.Name, data));
            obj[m.Name] = registers != null && registers.TryGetValue(m.Name, out var previous) && IdOffset(m.ElementType) is { } idOffset
                ? ValueConverter.ChangedEntries(slice, count, size, idOffset, previous, entry => Scalar(m.ElementType, entry))
                : Convert(m.ElementType, slice, count);
        }
        return obj;
    }

    public LogixTemplate TemplateOf(ushort type) => template(CipType.TemplateId(type));

    public int SizeOf(ushort type) => CipType.IsStruct(type) ? template(CipType.TemplateId(type)).Size : CipType.AtomicSize(type);

    public string NameOf(ushort type) => CipType.IsStruct(type) ? template(CipType.TemplateId(type)).Name : CipType.AtomicName(type);

    /// <summary>Where an entry's <c>nId</c> (4 bytes) lies in a structure; null for other types.</summary>
    public int? IdOffset(ushort type) =>
        CipType.IsStruct(type) && template(CipType.TemplateId(type)).Member("nId") is { IsArray: false } id && CipType.AtomicSize(id.ElementType) == 4
            ? id.Offset
            : null;

    /// <summary>
    /// The value of the count member of array <paramref name="arrayName"/> (<c>aProducts</c> → <c>nProductCount</c>),
    /// or int.MaxValue when the structure has none.
    /// </summary>
    public static int CountOf(LogixTemplate t, string arrayName, ReadOnlySpan<byte> data)
    {
        var member = ValueConverter.CountMemberName(arrayName) is { } name ? t.Member(name) : null;
        if (member == null || member.IsArray || CipType.IsStruct(member.ElementType)) return int.MaxValue;
        var raw = data.Slice(member.Offset, CipType.AtomicSize(member.ElementType));
        long value = (byte)member.ElementType switch
        {
            0xC2 => (sbyte)raw[0],
            0xC6 => raw[0],
            0xC3 => BinaryPrimitives.ReadInt16LittleEndian(raw),
            0xC7 => BinaryPrimitives.ReadUInt16LittleEndian(raw),
            0xC4 => BinaryPrimitives.ReadInt32LittleEndian(raw),
            0xC8 => BinaryPrimitives.ReadUInt32LittleEndian(raw),
            _ => int.MaxValue, // not an integer count: keep the whole array
        };
        return (int)Math.Clamp(value, 0, int.MaxValue);
    }

    private JsonNode? Scalar(ushort type, ReadOnlySpan<byte> data)
    {
        if (CipType.IsStruct(type))
        {
            var t = template(CipType.TemplateId(type));
            return t.IsString ? Text(t, data) : Struct(t, data);
        }
        return (byte)type switch
        {
            CipType.Bool => JsonValue.Create(data[0] != 0),
            0xCA => JsonValue.Create(BinaryPrimitives.ReadSingleLittleEndian(data)),
            0xCB => JsonValue.Create(BinaryPrimitives.ReadDoubleLittleEndian(data)),
            0xC2 or 0xC3 or 0xC4 or 0xC5 => ValueConverter.ConvertInteger(data, signed: true),
            _ => ValueConverter.ConvertInteger(data, signed: false),
        };
    }

    /// <summary>A string type's text: <c>LEN</c> characters of <c>DATA</c>.</summary>
    private static JsonValue Text(LogixTemplate t, ReadOnlySpan<byte> data)
    {
        var len = t.Members[0];
        var chars = t.Members[1];
        int length = Math.Clamp(BinaryPrimitives.ReadInt32LittleEndian(data[len.Offset..]), 0, chars.Count);
        return JsonValue.Create(Encoding.Latin1.GetString(data.Slice(chars.Offset, length)));
    }
}
