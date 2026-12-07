using System.Buffers.Binary;
using System.Text;
using System.Text.RegularExpressions;
using AdsBridge;

namespace AdsBridge.Tests;

/// <summary>A member of a fake template: its type (with 0x2000 for an array), info (count or bit) and offset.</summary>
public sealed record FakeMember(string Name, ushort Type, int Info, int Offset);

/// <summary>
/// A Logix controller as libplctag presents it (core 2.7.2): <c>@tags</c> listings, <c>@udt/&lt;id&gt;</c>
/// templates and tag bytes, each in libplctag's layout. Every tag is a byte image; a read of a member, an element or
/// a range of elements is cut from it by the controller's own templates. Records every read.
/// </summary>
public sealed class FakeController : ICipReader
{
    private readonly Dictionary<int, (string Name, int Size, FakeMember[] Members)> _templates = new();
    private readonly Dictionary<string, List<(string Name, ushort Type, int[] Dims)>> _listings = new();
    private readonly Dictionary<string, byte[]> _images = new(StringComparer.OrdinalIgnoreCase);

    public List<(string Name, int Count)> Reads { get; } = [];

    public void Template(int id, string name, int size, params FakeMember[] members) => _templates[id] = (name, size, members);

    /// <summary>A tag in the controller scope (<paramref name="scope"/> "") or a program's (<c>Program:Line1</c>).</summary>
    public void Tag(string scope, string name, ushort type, byte[] image, params int[] dims)
    {
        if (!_listings.TryGetValue(scope, out var list))
        {
            _listings[scope] = list = [];
            // A controller lists each program as a tag of its own, Program:<name>.
            if (scope.Length > 0) Tag("", scope, 0x1068, []);
        }
        list.Add((name, type, dims));
        _images[scope.Length == 0 ? name : $"{scope}.{name}"] = image;
    }

    public byte[] Image(string tag) => _images[tag];

    public Task<byte[]> ReadAsync(string name, int count)
    {
        Reads.Add((name, count));
        if (name.EndsWith("@tags")) return Task.FromResult(Listing(name == "@tags" ? "" : name[..^".@tags".Length]));
        if (name.StartsWith("@udt/")) return Task.FromResult(TemplateBytes(int.Parse(name[5..])));
        return Task.FromResult(Value(name, count));
    }

    public void Reset() { }

    public void Dispose() { }

    private int SizeOf(ushort type) => (type & 0x8000) != 0 ? _templates[type & 0x0FFF].Size : (byte)type switch
    {
        0xC1 or 0xC2 or 0xC6 => 1,
        0xC3 or 0xC7 => 2,
        0xC4 or 0xC8 or 0xCA => 4,
        _ => 8,
    };

    /// <summary>Walks a tag path through the templates to the bytes it names, as the controller does.</summary>
    private byte[] Value(string path, int count)
    {
        string scope = path.StartsWith("Program:") ? path[..path.IndexOf('.')] : "";
        string rest = scope.Length == 0 ? path : path[(scope.Length + 1)..];
        var parts = Regex.Matches(rest, @"([A-Za-z_]\w*)|\[(\d+)\]").Cast<Match>().ToList();
        string tagName = parts[0].Value;
        var tag = _listings.GetValueOrDefault(scope)?.FirstOrDefault(t => t.Name == tagName);
        if (tag?.Name == null) throw new SymbolNotFoundException(path);
        var image = _images[scope.Length == 0 ? tagName : $"{scope}.{tagName}"];
        ushort type = tag.Value.Type;
        int offset = 0;
        int elements = tag.Value.Dims.Length == 0 ? 0 : tag.Value.Dims[0];
        FakeMember? bit = null;
        foreach (var part in parts.Skip(1))
        {
            if (part.Groups[2].Success)
            {
                offset += int.Parse(part.Groups[2].Value) * SizeOf(type);
                elements = 0;
                continue;
            }
            var member = _templates[type & 0x0FFF].Members.FirstOrDefault(m => m.Name == part.Groups[1].Value)
                ?? throw new SymbolNotFoundException(path);
            offset += member.Offset;
            type = (ushort)(member.Type & ~0x2000);
            elements = (member.Type & 0x2000) != 0 ? member.Info : 0;
            bit = (byte)type == 0xC1 && (type & 0x8000) == 0 ? member : null;
        }
        if (bit != null) return [(byte)((image[offset] >> bit.Info & 1) != 0 ? 1 : 0)];
        int length = SizeOf(type) * (count > 1 || elements == 0 ? count : elements);
        return image.AsSpan(offset, length).ToArray();
    }

    private byte[] Listing(string scope)
    {
        var bytes = new List<byte>();
        uint instance = 1;
        foreach (var (name, type, dims) in _listings.GetValueOrDefault(scope) ?? [])
        {
            var entry = new byte[22];
            BinaryPrimitives.WriteUInt32LittleEndian(entry, instance++);
            BinaryPrimitives.WriteUInt16LittleEndian(entry.AsSpan(4), (ushort)(type | dims.Length << 13));
            BinaryPrimitives.WriteUInt16LittleEndian(entry.AsSpan(6), (ushort)SizeOf(type));
            for (int d = 0; d < dims.Length; d++) BinaryPrimitives.WriteUInt32LittleEndian(entry.AsSpan(8 + 4 * d), (uint)dims[d]);
            BinaryPrimitives.WriteUInt16LittleEndian(entry.AsSpan(20), (ushort)name.Length);
            bytes.AddRange(entry);
            bytes.AddRange(Encoding.ASCII.GetBytes(name));
        }
        return [.. bytes];
    }

    /// <summary>Header (id, definition words, size, member count, handle), members (info, type, offset), names.</summary>
    private byte[] TemplateBytes(int id)
    {
        var (name, size, members) = _templates[id];
        var bytes = new byte[14 + 8 * members.Length];
        BinaryPrimitives.WriteUInt16LittleEndian(bytes, (ushort)id);
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(6), (uint)size);
        BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(10), (ushort)members.Length);
        for (int i = 0; i < members.Length; i++)
        {
            var m = bytes.AsSpan(14 + 8 * i);
            BinaryPrimitives.WriteUInt16LittleEndian(m, (ushort)members[i].Info);
            BinaryPrimitives.WriteUInt16LittleEndian(m[2..], members[i].Type);
            BinaryPrimitives.WriteUInt32LittleEndian(m[4..], (uint)members[i].Offset);
        }
        var names = $"{name};n\0" + string.Concat(members.Select(m => m.Name + "\0"));
        return [.. bytes, .. Encoding.ASCII.GetBytes(names)];
    }
}
