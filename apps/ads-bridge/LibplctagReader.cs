using libplctag;

namespace AdsBridge;

/// <summary>Where a Logix controller is: libplctag's gateway (IP), CIP path and PLC kind.</summary>
public sealed record EipOptions(string Gateway, string Path, string Plc)
{
    public static bool Requested(string[] args) => Value(args, "--driver") == "eip";

    public static EipOptions Parse(string[] args) =>
        new(Value(args, "--gateway") ?? throw new ArgumentException("--gateway is required for --driver eip"),
            Value(args, "--path") ?? "1,0",
            Value(args, "--plc") ?? "ControlLogix");

    private static string? Value(string[] args, string flag)
    {
        int i = Array.IndexOf(args, flag);
        return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
    }
}

/// <summary>
/// Reads tags through libplctag (ADR 0025). A tag is created once per name and element count and kept, so its
/// connection is reused; libplctag packs reads that are in flight together into few requests.
/// </summary>
public sealed class LibplctagReader(EipOptions options) : ICipReader
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(5);
    private readonly Dictionary<(string Name, int Count), Tag> _tags = new();
    private readonly PlcType _plcType = Enum.Parse<PlcType>(options.Plc, ignoreCase: true);

    public async Task<byte[]> ReadAsync(string name, int count)
    {
        if (!_tags.TryGetValue((name, count), out var tag))
        {
            // Another count of the same array replaces its tag: a register's reads follow its count.
            foreach (var key in _tags.Keys.Where(k => k.Name == name).ToList())
            {
                _tags[key].Dispose();
                _tags.Remove(key);
            }
            tag = new Tag
            {
                Name = name,
                Gateway = options.Gateway,
                Path = options.Path,
                PlcType = _plcType,
                Protocol = Protocol.ab_eip,
                ElementCount = count,
                Timeout = Timeout,
            };
            _tags[(name, count)] = tag;
        }
        try
        {
            await tag.ReadAsync();
        }
        catch (LibPlcTagException e) when (e.Message == nameof(Status.ErrorNotFound))
        {
            throw new SymbolNotFoundException(name);
        }
        return tag.GetBuffer();
    }

    public void Dispose()
    {
        foreach (var tag in _tags.Values) tag.Dispose();
        _tags.Clear();
    }
}
