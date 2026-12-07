using System.Buffers.Binary;
using System.Text.Json.Nodes;
using TwinCAT;
using TwinCAT.Ads;
using TwinCAT.Ads.TypeSystem;
using TwinCAT.TypeSystem;

namespace AdsBridge;

public sealed record BridgeOptions(string AmsNetId, int AdsPort)
{
    public static BridgeOptions Parse(string[] args)
    {
        string netId = "127.0.0.1.1.1";
        int port = 851;
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (args[i] == "--ams-net-id") netId = args[i + 1];
            if (args[i] == "--ads-port") port = int.Parse(args[i + 1]);
        }
        return new BridgeOptions(netId, port);
    }
}

public sealed class SymbolNotFoundException(string path) : Exception($"Symbol not found: {path}");

/// <summary>Answers the gateway's requests for one PLC: over ADS (<see cref="Bridge"/>) or EtherNet/IP (<see cref="EipBridge"/>).</summary>
public interface IRequestHandler : IDisposable
{
    JsonNode? Handle(JsonObject request);

    /// <summary>Drops cached connection and symbol information after an error; the next request starts afresh.</summary>
    void Reset();
}

/// <summary>
/// Address and type information of one resolved symbol, with its counted arrays and how many entries of each the next
/// read fetches (from the previous count; see <see cref="ReadPlan"/>).
/// </summary>
internal sealed record ResolvedSymbol(
    uint IndexGroup,
    uint IndexOffset,
    int ByteSize,
    string TypeName,
    IDataType? DataType,
    IReadOnlyList<CountedArray> CountedArrays,
    int[] EntriesToRead)
{
    /// <summary>
    /// The symbol's bytes, kept from read to read: a register of a few hundred KB is not allocated anew every cycle.
    /// Every byte the conversion uses is read again each time; entries beyond a count may be stale but are never used.
    /// </summary>
    public byte[] Buffer { get; } = new byte[ByteSize];

    /// <summary>Per counted array its entries of the previous read as changes, by id (ADR 0013).</summary>
    public Dictionary<uint, byte[]>[] PreviousEntries { get; } = CountedArrays.Select(_ => new Dictionary<uint, byte[]>()).ToArray();
}

/// <summary>Handles gateway requests against one ADS target. Not thread-safe; requests are processed in order.</summary>
public sealed class Bridge(BridgeOptions options) : IRequestHandler
{
    /// <summary>ADSIGRP_SUMUP_READ: several reads in one ADS request.</summary>
    private const uint SumReadIndexGroup = 0xF080;

    private AdsClient? _client;
    private ISymbolLoader? _loader;
    private readonly Dictionary<string, ResolvedSymbol> _symbols = new();
    private bool _symbolsChanged;
    /// <summary>The session registers are read as changes in; another one starts with every entry.</summary>
    private string? _changesSession;

    public JsonNode? Handle(JsonObject request)
    {
        string op = request["op"]!.GetValue<string>();
        return op switch
        {
            "typeOf" => TypeOf(request["path"]!.GetValue<string>()),
            "read" => Read(request["path"]!.GetValue<string>()),
            "sumRead" => SumRead(request["paths"]!.AsArray().Select(p => p!.GetValue<string>()).ToList(), request["changes"]?.GetValue<string>()),
            "sumWrite" => WriteAll(request["writes"]!.AsArray()),
            _ => throw new InvalidOperationException($"Unknown op '{op}'"),
        };
    }

    /// <summary>Drops the connection and all cached symbol information; the next request reconnects.</summary>
    public void Reset()
    {
        _symbols.Clear();
        _changesSession = null;
        _loader = null;
        _client?.Dispose();
        _client = null;
    }

    public void Dispose() => Reset();

    private AdsClient Client()
    {
        if (_client is { IsConnected: true }) return _client;
        Reset();
        var client = new AdsClient();
        client.Connect(AmsNetId.Parse(options.AmsNetId), options.AdsPort);
        client.AdsSymbolVersionChanged += (_, _) => _symbolsChanged = true;
        _client = client;
        return client;
    }

    private ISymbolLoader Loader()
    {
        _loader ??= SymbolLoaderFactory.Create(Client(), new SymbolLoaderSettings(SymbolsLoadMode.VirtualTree));
        return _loader;
    }

    private ResolvedSymbol? Resolve(string path)
    {
        if (_symbols.TryGetValue(path, out var cached)) return cached;
        var client = Client();
        var error = client.TryReadSymbol(path, out IAdsSymbol? symbol);
        // Check the error first: an unreachable target (no route, runtime stopped) also leaves the symbol null.
        if (error == AdsErrorCode.DeviceSymbolNotFound) return null;
        if (error != AdsErrorCode.NoError) throw new AdsErrorException($"Reading symbol {path} failed", error);
        if (symbol == null) return null;
        Loader().DataTypes.TryGetType(symbol.TypeName, out IDataType? dataType);
        var arrays = ReadPlan.CountedArrays(symbol.IndexGroup, dataType);
        // The first read takes the reserve only; it learns the counts.
        var entries = arrays.Select(a => ReadPlan.WithReserve(0, a.Capacity)).ToArray();
        var resolved = new ResolvedSymbol(symbol.IndexGroup, symbol.IndexOffset, symbol.ByteSize, symbol.TypeName, dataType, arrays, entries);
        _symbols[path] = resolved;
        return resolved;
    }

    /// <summary>Writes leaf values in one sum-write, in order (ADR 0017); answers null.</summary>
    private JsonNode? WriteAll(JsonArray writes)
    {
        SumWrite.Run(Client(), Resolve, writes);
        return null;
    }

    private ResolvedSymbol Require(string path) => Resolve(path) ?? throw new SymbolNotFoundException(path);

    private JsonNode? TypeOf(string path) => Resolve(path)?.TypeName is { } name ? JsonValue.Create(name) : null;

    private JsonNode? Read(string path) => SumRead([path])[0]?.DeepClone();

    /// <summary>
    /// Reads several symbols in one go. With <paramref name="changes"/> (a session chosen by the gateway) registers come
    /// as changes since the previous read of the same session; a new session starts with every entry.
    /// </summary>
    private JsonNode SumRead(IReadOnlyList<string> paths, string? changes = null)
    {
        if (_symbolsChanged)
        {
            // Addresses may have moved after a download or online change: make the gateway rediscover.
            _symbolsChanged = false;
            Reset();
            throw new InvalidOperationException("PLC symbols changed (download or online change); rediscovering");
        }
        var symbols = paths.Select(Require).ToList();
        var buffers = symbols.Select(s => s.Buffer).ToList();

        // One sum-read: each symbol whole, its counted arrays as far as the previous count plus a reserve. If a register
        // counts more entries than were read (many added at once), everything is read again with the new count: reading
        // only the missing entries later could mix two PLC cycles, with entries moved up in between.
        for (bool fits = false; !fits;)
        {
            var parts = new List<(int Symbol, Segment Segment)>();
            for (int i = 0; i < symbols.Count; i++)
            {
                foreach (var segment in ReadPlan.Segments(symbols[i].ByteSize, symbols[i].CountedArrays, symbols[i].EntriesToRead))
                    parts.Add((i, segment));
            }
            ReadParts(symbols, buffers, parts, paths);

            fits = true;
            for (int i = 0; i < symbols.Count; i++)
            {
                var arrays = symbols[i].CountedArrays;
                for (int k = 0; k < arrays.Count; k++)
                {
                    // Counts are clamped to the capacity, so a second pass reads at least every counted entry.
                    int count = arrays[k].CountIn(buffers[i]);
                    if (count > symbols[i].EntriesToRead[k]) fits = false;
                    symbols[i].EntriesToRead[k] = ReadPlan.WithReserve(count, arrays[k].Capacity);
                }
            }
        }

        if (changes != null && changes != _changesSession)
        {
            _changesSession = changes;
            foreach (var symbol in _symbols.Values) foreach (var previous in symbol.PreviousEntries) previous.Clear();
        }
        var result = new JsonArray();
        for (int i = 0; i < symbols.Count; i++) result.Add(ValueConverter.Convert(symbols[i], buffers[i], changes != null));
        return result;
    }

    /// <summary>A sum-read accepts at most this many reads.</summary>
    private const int MaxReadsPerSumRead = 500;

    /// <summary>Reads byte ranges of symbols into their buffers, in as few sum-reads as allowed.</summary>
    private void ReadParts(
        IReadOnlyList<ResolvedSymbol> symbols,
        IReadOnlyList<byte[]> buffers,
        IReadOnlyList<(int Symbol, Segment Segment)> parts,
        IReadOnlyList<string> paths)
    {
        for (int start = 0; start < parts.Count; start += MaxReadsPerSumRead)
        {
            int n = Math.Min(MaxReadsPerSumRead, parts.Count - start);
            // Request: per read (indexGroup, indexOffset, length). Response: per read an error code, then all data.
            var request = new byte[n * 12];
            int dataLength = 0;
            for (int j = 0; j < n; j++)
            {
                var (s, segment) = parts[start + j];
                var span = request.AsSpan(j * 12);
                BinaryPrimitives.WriteUInt32LittleEndian(span, symbols[s].IndexGroup);
                BinaryPrimitives.WriteUInt32LittleEndian(span[4..], symbols[s].IndexOffset + (uint)segment.Offset);
                BinaryPrimitives.WriteUInt32LittleEndian(span[8..], (uint)segment.Length);
                dataLength += segment.Length;
            }
            var response = new byte[n * 4 + dataLength];
            Client().ReadWrite(SumReadIndexGroup, (uint)n, response.AsMemory(), request.AsMemory());

            int offset = n * 4;
            for (int j = 0; j < n; j++)
            {
                var (s, segment) = parts[start + j];
                uint error = BinaryPrimitives.ReadUInt32LittleEndian(response.AsSpan(j * 4));
                if (error != 0) throw new InvalidOperationException($"ADS sum-read failed for {paths[s]}: error 0x{error:X}");
                response.AsSpan(offset, segment.Length).CopyTo(buffers[s].AsSpan(segment.Offset));
                offset += segment.Length;
            }
        }
    }
}
