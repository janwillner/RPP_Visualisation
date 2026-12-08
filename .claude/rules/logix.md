---
paths:
  - "logix/**"
  - "plc/library/*_Logix/**"
---

# Logix library (`logix/`, ADR 0026)

`Syn_Visu` for Rockwell Logix 5x80 (v33+, Studio 5000): per library version a folder
`plc/library/Syn_Visu_<version>_Logix/` of one AOI export per AOI (`<AOI>.L5X`), next to the TwinCAT library of the
same version. No XTS.

## Generation

- `logix/export/Syn_Visu.xml`: PLCopen XML of `Syn_Visu`'s `DUTs` and `GVLs` folders, exported with the TwinCAT MCP
  tool `plc_export_plcopen`. TwinCAT stays the one truth for the structures; never edit the export by hand.
- `pnpm --filter @rpp/logix generate` (`src/generate.ts`) writes the folder anew for the export's version.
- `src/l5x.ts` (`generateLibrary`): from the component containers and the two tags it takes every structure they reach,
  in dependency order. Names stay the TwinCAT ones; enums become their base type (`UINT`); `LREAL` becomes `REAL`
  and an unsigned integer the signed one of its size (`UDINT` → `DINT`; Studio 5000 rejects both on import; AOI
  sources declare the Logix types too); `STRING(n)` becomes
  `VisuString<n>`; array capacities come from the GVL constants (Logix arrays are 0-based); consecutive BOOLs become
  bits of a hidden SINT as Studio 5000 exports them.
- Containers `FB_Visu<Type>` (conveyor, delta, cartesian, vision, sensor, station) hold `vo_Visu`, the contract
  structure the gateway reads, `sPath`, the tag path the application sets, and the AOIs' own data (`m_...`: the id,
  the conveyor's product index and modulo state), as the TwinCAT FB keeps it in its variables.
- Each file is what Studio 5000 exports for one AOI (`TargetType="AddOnInstructionDefinition"`): the AOI as target,
  the AOIs it calls and the data types they use as context, with their `Dependencies`. No rung, no program: it is
  imported with "Import Add-On Instruction" into any project.
- Tags `GVL_Visu_stManifest`, `GVL_Visu_stMachine` (`CONTROLLER_TAGS`; Logix has no GVL and no dots in tag names): an
  AOI export holds no tags, so the application creates them; their types come with Register and the machine's AOIs.
- Array capacities are the defaults of `VISU_GlobalConst_Param`; a Logix application cannot change them.
- `pnpm package` ships the folder of the packaged Syn_Visu version as `plc/Syn_Visu_<version>_Logix/`. It is
  released unverified: importing into Studio 5000 and the test L5X (#69) are still open.

## Add-On Instructions (`logix/aoi/`, `src/aoi.ts`)

- One Logix ST file per method, `Visu<Type>_<Method>` per type with the component first; Machine takes
  `GVL_Visu_stMachine` (no Register). The header format and the placeholders (constants, enum values, the version, a
  timestamp, the index slot) are documented in `src/aoi.ts`; values come from the export, never typed in.
- Logix ST as the AOIs need it: no pointers, MEMCMP or RETURN; compare member by member (BOOLs with XOR), copy with
  `COP` entry by entry, BOOLs as 1 / 0, array indices in DINT locals. Every config change raises
  `Manifest.nConfigVersion` (the AOIs take the manifest; no reference is kept). A Logix tag has no initial values:
  what TwinCAT initialises (a conveyor's `bBody`) Register sets when it adds the component.

## Seam and tests

`logix/test/l5x.test.ts` tests the generated files: every Logix component type and the machine entry map through the
gateway's own mapping (`mapConfig` / `mapState` / `mapPlc`) from a zero-valued tag, names are Logix identifiers of at
most 40 characters, no XTS, limits as in TwinCAT, and the folder in `plc/library/` is the generator's output for the
export (regenerate after a new export). Per file: its AOI as target, everything it uses inside, callees and types
before their use. For the AOIs: one per non-XTS method of the method reference (section 19.2), Logix names, no
placeholder left, blocks closed.

Importing into Studio 5000 is checked by hand on Logix Echo or a controller.
