---
paths:
  - "logix/**"
  - "plc/library/*.L5X"
---

# Logix library (`logix/`, ADR 0026)

`Syn_Visu` for Rockwell Logix 5x80 (v33+, Studio 5000): one L5X per library version,
`plc/library/Syn_Visu_<version>.L5X`, next to the TwinCAT library of the same version. No XTS.

## Generation

- `logix/export/Syn_Visu.xml`: PLCopen XML of `Syn_Visu`'s `DUTs` and `GVLs` folders, exported with the TwinCAT MCP
  tool `plc_export_plcopen`. TwinCAT stays the one truth for the structures; never edit the export by hand.
- `pnpm --filter @rpp/logix generate` (`src/generate.ts`) writes the L5X for the export's library version.
- `src/l5x.ts` (`generateL5x`): from the component containers and the two tags it takes every structure they reach,
  in dependency order. Names stay the TwinCAT ones; enums become their base type (`UINT`); `STRING(n)` becomes
  `VisuString<n>`; array capacities come from the GVL constants (Logix arrays are 0-based); consecutive BOOLs become
  bits of a hidden SINT as Studio 5000 exports them.
- Containers `FB_Visu<Type>` (conveyor, delta, cartesian, vision, sensor, station) hold `vo_Visu`, the contract
  structure the gateway reads, and `sPath`, the tag path the application sets.
- Tags: `GVL_Visu_stManifest`, `GVL_Visu_stMachine` (Logix has no GVL and no dots in tag names).
- The L5X is one rung (`NOP();`) with every data type and tag as its context: importing the rung adds them.
- Array capacities are the defaults of `VISU_GlobalConst_Param`; a Logix application cannot change them.
- Until the AOIs (#68) are in, the L5X in `plc/library/` holds only the data types and is not released: the next
  `Syn_Visu` release ships the first complete one.

## Seam and tests

`logix/test/l5x.test.ts` tests the generated L5X: every Logix component type and the machine entry map through the
gateway's own mapping (`mapConfig` / `mapState` / `mapPlc`) from a zero-valued tag, types come before their use,
names are Logix identifiers of at most 40 characters, no XTS, limits as in TwinCAT, and the L5X in `plc/library/`
is the generator's output for the export (regenerate after a new export).

Importing into Studio 5000 is checked by hand on Logix Echo or a controller.
