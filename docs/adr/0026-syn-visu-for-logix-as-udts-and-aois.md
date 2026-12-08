# Syn_Visu for Logix as UDTs and Add-On Instructions in L5X files

A Logix application needs the same contract as a TwinCAT one, and writing the product registers and manifest by hand
is error-prone. So `Syn_Visu` is ported to Studio 5000 as an L5X with the contract structures as UDTs and the library's
logic as Add-On Instructions (AOIs). The contract stays one: the UDTs and their members carry the TwinCAT names, the
gateway maps them with the same code and both sides share `PROTOCOL_VERSION`. Every `Syn_Visu` release ships the
matching `plc/library/Syn_Visu_<version>_Logix/`, one AOI export per AOI with the AOIs and UDTs it uses (a rung export
cannot be imported as a library); a release is complete only with both.

Logix has no methods, inheritance, pointers, enums or instance paths, so:

- A component is a container UDT per type (`FB_VisuConveyor`, ...) holding the contract structure `vo_Visu` and the
  internal data (`m_...`, including the product index). The application declares one tag per component.
- Every method becomes one AOI per concrete type, `Visu<Type>_<Method>` (e.g. `VisuConveyor_LatchProduct`), taking the
  component and the manifest as InOut: without pointers the manifest must be passed to raise `nConfigVersion`. Methods
  of the base FBs are written once and inserted per type. Indices stay 1-based as in the method reference.
- The application sets the component's tag path in its `sPath` member; `Register` appends `.vo_Visu` and enters it in
  the manifest, a controller tag `GVL_Visu_stManifest`.
- `nTimestamp` and `nTime` keep their meaning: the AOIs convert `WallClockTime` (µs since 1970) to ns since 2000.
- Enum values are numbers documented in the PLC library guide, which gets a Studio 5000 section instead of a guide
  of its own.
- LREAL members and parameters are REAL: Studio 5000 v38 rejects LREAL when importing them. The gateway reads either;
  32 bits keep positions in mm to about 0.01 mm up to 100 m, an ever-growing belt position gets coarser (about 1 mm at
  10 km), so Logix conveyors had better use the modulo belt position.
- Unsigned integers are the signed type of their size (`UDINT` → `DINT`, enums `INT`), which Studio 5000 v38 rejects
  on import too: ids, counts and versions stay far below the signed limits (ids up to 2^31 - 1).
- XTS gantries and XTS loops are not ported: Logix machines have no XTS.

The UDTs are generated from a PLCopen XML export of `Syn_Visu`, so TwinCAT stays the one truth for the structures.
The AOI logic cannot be translated automatically and is written by hand as Logix ST in `logix/`, outside `plc/`, whose
files only the TwinCAT tools change. A Node generator in `logix/` assembles UDTs and AOIs into the L5X files.

## Considered Options

- **UDTs only.** Much less to maintain, but every Logix application would reimplement registers, zones and the
  manifest.
- **Base methods once, on the sub-structure** (`VisuSetPose(Infeed1.vo_Visu.stConfig.stPose, ...)`). About half the
  AOIs, but the caller has to pick the right sub-structure by hand.
- **One AOI per type with a command input.** Few AOIs, but an API unlike the method reference.
- **Finding components by type through `@tags` instead of `sPath`.** No typed paths, but more gateway logic and only
  for top-level tags.

## Consequences

- A test L5X ports the TcUnit cases of `_FB_Test*`; it runs on Logix Echo or hardware, and an automated script reads
  its result. Running it is a release step, like the demo L5X used for acceptance and EtherNet/IP measurements.
- Changing the library's behaviour means changing the TwinCAT method and its AOI in the same change.
