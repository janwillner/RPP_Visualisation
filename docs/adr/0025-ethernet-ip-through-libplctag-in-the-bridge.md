# EtherNet/IP through libplctag in the bridge process

The visualisation should also show machines controlled by Rockwell ControlLogix / CompactLogix 5x80 (firmware v33 or
later, programmed in Studio 5000). The gateway reads such a source over EtherNet/IP (CIP) with libplctag, through
libplctag.NET 1.6 in the existing .NET bridge process (`apps/ads-bridge`), as a second driver next to `TwinCAT.Ads`
(`--driver eip`). The bridge keeps its JSON line protocol and the `SymbolAccess` seam stays unchanged: discovery, the
generic mapping and the product registers as changes (ADR 0013) work for both drivers. Only `Syn_Visu` is read;
EtherNet/IP sources are read-only, so parameter sets, recipes, the configurator and the Simulator stay TwinCAT-only.

## Considered Options

- **A second bridge (`apps/eip-bridge`).** It would keep libplctag out of the ADS bridge, but needs a second
  packaging path and a second copy of the read plan and change comparison.
- **Node FFI (e.g. koffi) on the libplctag C library.** No .NET for an EtherNet/IP-only machine, but a native binding
  in the gateway and the change comparison rewritten in TypeScript.
- **libplctag.NET 2.0 (alpha).** A cleaner native layout (`runtimes/<rid>/native`), but not released.

## Consequences

- The bridge decodes a Logix tag from its raw bytes with the UDT templates it reads from the controller (`@tags`,
  `@udt/<id>`), the way it uses ADS type information today. Like over ADS it reads an array only up to its count member
  plus a reserve.
- A source is either an ADS source (AmsNetId, port) or an EtherNet/IP source (`gateway` IP, CIP `path` default `1,0`,
  `plc` default `ControlLogix`, `name`). Both kinds may be mixed in one gateway and one scene (ADR 0005); each source
  keeps its own bridge process.
- A gateway with only EtherNet/IP sources runs on any Windows PC; it needs no TwinCAT and no AMS router.
- libplctag.NET 1.6 extracts its native DLL at runtime, which fails in the service's read-only program folder: the
  package ships `plctag.dll` and the bridge sets `ForceExtractLibrary = false`. libplctag is MPL-2.0 / LGPL.
- An EtherNet/IP source updates more slowly than ADS (a CIP packet carries about 4 KB); the acquisition loop does not
  overlap, so it simply runs at the rate the controller allows, and the web interpolates as before.
- The bridge's decoder is tested against `@tags` / `@udt` answers and tag bytes in libplctag's layout, built by the
  tests until bytes recorded from a controller or Logix Echo replace them; libplctag's `ab_server` knows no nested
  UDTs and no member paths and serves only a smoke test.
