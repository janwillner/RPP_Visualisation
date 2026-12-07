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
    private string? _changesSession;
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
        _changesSession = null;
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
        return _resolved[path] = new ResolvedTag(path, type, count, count > 0 ? $"ARRAY [0..{count - 1}] OF {name}" : name, CountedArrays(type, count));
    }

    /// <summary>The large counted arrays of a structure, read only as far as their count (see <see cref="ReadPlan"/>).</summary>
    private List<LogixMember> CountedArrays(ushort type, int count)
    {
        if (count != 0 || !CipType.IsStruct(type)) return [];
        var t = Template(CipType.TemplateId(type));
        if (t.IsString) return [];
        return t.Members
            .Where(m => m.IsArray && m.Count * Values.SizeOf(m.ElementType) >= ReadPlan.MinSplitBytes
                && ValueConverter.CountMemberName(m.Name) is { } c && t.Member(c) != null)
            .ToList();
    }

    /// <summary>
    /// Reads several tags. A structure with a counted array is read member by member, the array only as far as its
    /// previous count plus a reserve; if a count outgrew what was read, everything is read again (as over ADS). The
    /// reads go out together, so libplctag packs them into few requests.
    /// </summary>
    private JsonArray SumRead(IReadOnlyList<string> paths, string? changes = null)
    {
        var tags = paths.Select(p => Resolve(p) ?? throw new SymbolNotFoundException(p)).ToList();
        for (bool fits = false; !fits;)
        {
            // Each tag once, even when named twice or read as a whole and in parts: one read of a libplctag tag at a time.
            var reads = tags.Distinct().SelectMany(t => t.Parts(Values)).GroupBy(r => (r.Name, r.Count)).ToList();
            var results = Task.WhenAll(reads.Select(g => cip.ReadAsync(g.Key.Name, g.Key.Count))).GetAwaiter().GetResult();
            for (int i = 0; i < reads.Count; i++) foreach (var read in reads[i]) read.Store(results[i]);
            fits = tags.All(t => t.UpdateEntries(Values));
        }
        if (changes != null && changes != _changesSession)
        {
            _changesSession = changes;
            foreach (var t in _resolved.Values) foreach (var previous in t.Previous.Values) previous.Clear();
        }
        var result = new JsonArray();
        foreach (var t in tags) result.Add(t.Convert(Values, changes != null));
        return result;
    }
}

/// <summary>One read of a tag: a name and element count, and where its bytes go.</summary>
internal sealed record CipRead(string Name, int Count, Action<byte[]> Store);

/// <summary>A resolved tag path: its type, element count (0 = no array), its counted arrays and its last bytes.</summary>
internal sealed class ResolvedTag(string path, ushort type, int count, string typeName, IReadOnlyList<LogixMember> countedArrays)
{
    public string TypeName => typeName;

    /// <summary>Per counted array the entries to read next; the first read takes the reserve only.</summary>
    private readonly int[] _entries = countedArrays.Select(a => Block(0, a.Count)).ToArray();

    /// <summary>
    /// Entries to read after a count: the reserve, rounded up to blocks of 64, so the read (a libplctag tag per element
    /// count) changes only every few dozen products, not with every one.
    /// </summary>
    private static int Block(int count, int capacity) => Math.Min(capacity, (ReadPlan.WithReserve(count, capacity) + 63) / 64 * 64);

    /// <summary>Per counted array its entries of the previous read as changes, by id (ADR 0013).</summary>
    public Dictionary<string, Dictionary<uint, byte[]>> Previous { get; } = countedArrays.ToDictionary(a => a.Name, _ => new Dictionary<uint, byte[]>());

    private byte[]? _buffer;

    public IEnumerable<CipRead> Parts(LogixValues values)
    {
        int size = values.SizeOf(type) * Math.Max(1, count);
        if (_buffer?.Length != size) _buffer = new byte[size];
        var buffer = _buffer;
        if (countedArrays.Count == 0)
        {
            yield return new CipRead(path, Math.Max(1, count), bytes => Copy(bytes, buffer, 0, size, path));
            yield break;
        }
        // Member by member: a counted array as far as needed, every other member whole.
        var t = values.TemplateOf(type);
        foreach (var m in t.Members)
        {
            if (m.Hidden) continue;
            int k = countedArrays.ToList().FindIndex(a => a.Name == m.Name);
            if (m.IsBool)
            {
                yield return new CipRead($"{path}.{m.Name}", 1, bytes => SetBit(buffer, m, bytes));
                continue;
            }
            int elementSize = values.SizeOf(m.ElementType);
            if (k < 0)
            {
                yield return new CipRead($"{path}.{m.Name}", m.Count, bytes => Copy(bytes, buffer, m.Offset, m.Count * elementSize, $"{path}.{m.Name}"));
                continue;
            }
            int n = _entries[k];
            if (n > 0) yield return new CipRead($"{path}.{m.Name}[0]", n, bytes => Copy(bytes, buffer, m.Offset, n * elementSize, $"{path}.{m.Name}"));
        }
    }

    /// <summary>Takes the counts just read; false if one outgrew the entries read, so the tag must be read again.</summary>
    public bool UpdateEntries(LogixValues values)
    {
        if (countedArrays.Count == 0) return true;
        var t = values.TemplateOf(type);
        bool fits = true;
        for (int k = 0; k < countedArrays.Count; k++)
        {
            int capacity = countedArrays[k].Count;
            int counted = Math.Min(capacity, LogixValues.CountOf(t, countedArrays[k].Name, _buffer!));
            if (counted > _entries[k]) fits = false;
            _entries[k] = Block(counted, capacity);
        }
        return fits;
    }

    public JsonNode? Convert(LogixValues values, bool changes) =>
        changes && countedArrays.Count > 0
            ? values.Struct(values.TemplateOf(type), _buffer!, Previous)
            : values.Convert(type, _buffer!, count);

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
