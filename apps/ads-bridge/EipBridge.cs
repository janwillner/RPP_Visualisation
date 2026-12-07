using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace AdsBridge;

/// <summary>Reads the raw bytes of tags from a Logix controller; the bridge's only contact with EtherNet/IP.</summary>
public interface ICipReader : IDisposable
{
    /// <summary>
    /// <paramref name="count"/> elements of the tag <paramref name="name"/> (a member path, an array element, or a
    /// special tag such as <c>@tags</c> or <c>@udt/12</c>). Throws <see cref="SymbolNotFoundException"/> when the
    /// controller has no such tag.
    /// </summary>
    Task<byte[]> ReadAsync(string name, int count);

    /// <summary>Drops its tags after an error: the next read starts afresh, with the sizes the controller has now.</summary>
    void Reset();
}

/// <summary>
/// Handles gateway requests against a Logix controller over EtherNet/IP (ADR 0025). Paths are Logix tag paths
/// (<c>GVL_Visu_stManifest</c>, <c>Infeed1.vo_Visu.stState</c>, <c>Program:Line1.Infeed1.vo_Visu</c>); their types
/// come from the controller's tag listings and templates. Read-only. Not thread-safe; requests are processed in order.
/// </summary>
public sealed class EipBridge(ICipReader cip, TimeProvider? clock = null) : IRequestHandler
{
    /// <summary>
    /// A tag missing from a listing older than this reads the listing again, so a component downloaded later is found;
    /// a younger listing answers at once, as the gateway asks for tags that never exist (Syn_Config) at every discovery.
    /// </summary>
    private static readonly TimeSpan ListingMaxAge = TimeSpan.FromSeconds(10);

    private readonly TimeProvider _clock = clock ?? TimeProvider.System;
    private readonly Dictionary<string, (Dictionary<string, LogixTag> Tags, DateTimeOffset Read)> _listings = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<int, LogixTemplate> _templates = new();
    private readonly Dictionary<string, ResolvedTag> _resolved = new();
    private readonly ChangesSession _session = new();
    private LogixValues? _values;
    private LogixValues Values => _values ??= new(Template);

    public JsonNode? Handle(JsonObject request)
    {
        string op = request["op"]!.GetValue<string>();
        return op switch
        {
            "typeOf" => Resolve(request["path"]!.GetValue<string>()) is { } r ? JsonValue.Create(r.TypeName) : null,
            "read" => SumRead([request["path"]!.GetValue<string>()])[0]?.DeepClone(),
            "sumRead" => SumRead(request["paths"]!.AsArray().Select(p => p!.GetValue<string>()).ToList(), request["changes"]?.GetValue<string>()),
            "sumWrite" => throw new InvalidOperationException("EtherNet/IP sources are read-only"),
            _ => throw new InvalidOperationException($"Unknown op '{op}'"),
        };
    }

    /// <summary>Forgets tags and templates: after an error or a download they may have changed.</summary>
    public void Reset()
    {
        _listings.Clear();
        _templates.Clear();
        _resolved.Clear();
        _session.Reset();
        cip.Reset();
    }

    public void Dispose() => cip.Dispose();

    private LogixTemplate Template(int id)
    {
        if (!_templates.TryGetValue(id, out var t)) _templates[id] = t = LogixTemplate.Parse(Read($"@udt/{id}", 1));
        return t;
    }

    private byte[] Read(string name, int count) => cip.ReadAsync(name, count).GetAwaiter().GetResult();

    /// <summary>A tag of the controller (<paramref name="scope"/> "") or of a program; null when it has none.</summary>
    private LogixTag? FindTag(string scope, string name)
    {
        if (_listings.TryGetValue(scope, out var listing))
        {
            if (listing.Tags.TryGetValue(name, out var tag)) return tag;
            if (_clock.GetUtcNow() - listing.Read < ListingMaxAge) return null;
        }
        var bytes = Read(scope.Length == 0 ? "@tags" : $"{scope}.@tags", 1);
        var tags = LogixTag.ParseListing(bytes).ToDictionary(t => t.Name, StringComparer.OrdinalIgnoreCase);
        _listings[scope] = (tags, _clock.GetUtcNow());
        return tags.GetValueOrDefault(name);
    }

    private static readonly Regex Segment = new(@"\G(?:\.?([A-Za-z_][A-Za-z0-9_]*)|\[(\d+)\])", RegexOptions.Compiled);

    /// <summary>
    /// The tag a path names, walked through its structures' templates; null when there is none. Only found tags are
    /// kept: a missing one may be downloaded later.
    /// </summary>
    private ResolvedTag? Resolve(string path)
    {
        if (_resolved.TryGetValue(path, out var cached)) return cached;
        string scope = "";
        string rest = path;
        if (path.StartsWith("Program:", StringComparison.OrdinalIgnoreCase))
        {
            int dot = path.IndexOf('.');
            if (dot < 0) return null;
            scope = path[..dot];
            rest = path[(dot + 1)..];
        }
        var segments = Segment.Matches(rest).Cast<Match>().ToList();
        if (segments.Count == 0 || segments.Sum(s => s.Length) != rest.Length || !segments[0].Groups[1].Success) return null;
        // A controller lists each of its programs as a tag Program:<name>.
        if (scope.Length > 0 && FindTag("", scope) == null) return null;
        if (FindTag(scope, segments[0].Groups[1].Value) is not { } tag) return null;

        ushort type = tag.ElementType;
        int count = tag.Dimensions.Length == 0 ? 0 : tag.Dimensions.Aggregate(1, (a, d) => a * d);
        foreach (var s in segments.Skip(1))
        {
            if (s.Groups[2].Success)
            {
                if (count == 0 || int.Parse(s.Groups[2].Value) >= count) return null;
                count = 0;
                continue;
            }
            if (count != 0 || !CipType.IsStruct(type)) return null;
            var member = Template(CipType.TemplateId(type)).Member(s.Groups[1].Value);
            if (member == null) return null;
            type = member.ElementType;
            count = member.IsArray ? member.Count : 0;
        }
        string name = Values.NameOf(type);
        // A register is read in blocks of 64 entries: a libplctag tag per element count changes only every few dozen products.
        var read = new CountedRead(Values.SizeOf(type) * Math.Max(1, count), CountedArrays(type, count), block: 64);
        return _resolved[path] = new ResolvedTag(path, type, count, count > 0 ? $"ARRAY [0..{count - 1}] OF {name}" : name, read);
    }

    /// <summary>
    /// The large counted arrays of a structure, from its template, as the counted read describes them: those with an
    /// integer count member of 1, 2 or 4 bytes (as over ADS, ReadPlan.CountedArrays).
    /// </summary>
    private List<CountedArray> CountedArrays(ushort type, int count)
    {
        if (count != 0 || !CipType.IsStruct(type)) return [];
        var t = Template(CipType.TemplateId(type));
        if (t.IsString) return [];
        var arrays = new List<CountedArray>();
        foreach (var m in t.Members)
        {
            int elementSize = Values.SizeOf(m.ElementType);
            if (!m.IsArray || m.Count * elementSize < ReadPlan.MinSplitBytes) continue;
            if (ValueConverter.CountMemberName(m.Name) is not { } name || t.Member(name) is not { IsArray: false } counter) continue;
            int countSize = CipType.IsStruct(counter.ElementType) ? 0 : CipType.AtomicSize(counter.ElementType);
            if (countSize is not (1 or 2 or 4)) continue;
            bool signed = (byte)counter.ElementType is 0xC2 or 0xC3 or 0xC4;
            arrays.Add(new CountedArray(m.Name, m.Offset, elementSize, m.Count, counter.Offset, countSize, signed, Values.IdOffset(m.ElementType)));
        }
        return arrays;
    }

    /// <summary>
    /// Reads several tags. A structure with a counted array is read member by member, the array only as far as its
    /// previous count plus a reserve; if a count outgrew what was read, everything is read again (as over ADS). The
    /// reads go out together, so libplctag packs them into few requests.
    /// </summary>
    private JsonArray SumRead(IReadOnlyList<string> paths, string? changes = null)
    {
        var tags = paths.Select(p => Resolve(p) ?? throw new SymbolNotFoundException(p)).ToList();
        CountedRead.ReadUntilCountsFit(tags.Distinct().Select(t => t.Read).ToList(), () =>
        {
            // Each tag once, even when named twice or read as a whole and in parts: one read of a libplctag tag at a time.
            var reads = tags.Distinct().SelectMany(t => t.Parts(Values)).GroupBy(r => (r.Name, r.Count)).ToList();
            var results = Task.WhenAll(reads.Select(g => cip.ReadAsync(g.Key.Name, g.Key.Count))).GetAwaiter().GetResult();
            for (int i = 0; i < reads.Count; i++) foreach (var read in reads[i]) read.Store(results[i]);
        });
        _session.Enter(changes, _resolved.Values.Select(t => t.Read));
        var result = new JsonArray();
        foreach (var t in tags) result.Add(t.Convert(Values, changes != null));
        return result;
    }
}

/// <summary>One read of a tag: a name and element count, and where its bytes go.</summary>
internal sealed record CipRead(string Name, int Count, Action<byte[]> Store);

/// <summary>A resolved tag path: its type, element count (0 = no array) and the counted read of its bytes.</summary>
internal sealed class ResolvedTag(string path, ushort type, int count, string typeName, CountedRead read)
{
    public string TypeName => typeName;

    public CountedRead Read => read;

    /// <summary>The reads that fill the buffer: the tag whole, or a structure with a counted array member by member.</summary>
    public IEnumerable<CipRead> Parts(LogixValues values)
    {
        var buffer = read.Buffer;
        if (read.Arrays.Count == 0)
        {
            yield return new CipRead(path, Math.Max(1, count), bytes => Copy(bytes, buffer, 0, buffer.Length, path));
            yield break;
        }
        // Member by member: a counted array as far as the counted read asks, every other member whole.
        var t = values.TemplateOf(type);
        foreach (var m in t.Members)
        {
            if (m.Hidden) continue;
            if (m.IsBool)
            {
                yield return new CipRead($"{path}.{m.Name}", 1, bytes => SetBit(buffer, m, bytes));
                continue;
            }
            int elementSize = values.SizeOf(m.ElementType);
            int k = read.Arrays.ToList().FindIndex(a => a.Name == m.Name);
            if (k < 0)
            {
                yield return new CipRead($"{path}.{m.Name}", m.Count, bytes => Copy(bytes, buffer, m.Offset, m.Count * elementSize, $"{path}.{m.Name}"));
                continue;
            }
            int n = read.EntriesToRead(k);
            if (n > 0) yield return new CipRead($"{path}.{m.Name}[0]", n, bytes => Copy(bytes, buffer, m.Offset, n * elementSize, $"{path}.{m.Name}"));
        }
    }

    public JsonNode? Convert(LogixValues values, bool changes) =>
        changes && read.Arrays.Count > 0
            ? values.Struct(values.TemplateOf(type), read.Buffer, read)
            : values.Convert(type, read.Buffer, count);

    private static void Copy(byte[] bytes, byte[] buffer, int offset, int length, string name)
    {
        // Another size than the templates say: the program was changed; the gateway rediscovers.
        if (bytes.Length != length) throw new InvalidOperationException($"{name} read {bytes.Length} bytes, expected {length}: the controller's program changed");
        bytes.CopyTo(buffer, offset);
    }

    private static void SetBit(byte[] buffer, LogixMember m, byte[] bytes)
    {
        int mask = 1 << m.Info;
        buffer[m.Offset] = (byte)(bytes.Length > 0 && bytes[0] != 0 ? buffer[m.Offset] | mask : buffer[m.Offset] & ~mask);
    }
}
