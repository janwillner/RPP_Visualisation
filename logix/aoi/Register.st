(*@
types: Conveyor Delta Cartesian Vision Sensor Station
description: Adds the component to the manifest; its path is Component.sPath + '.vo_Visu'. nConfigVersion counts up when the entry is new. Idempotent: call it every cycle. A vision system, sensor or station also stamps its state here. Result FALSE for Id = 0, an empty or too long sPath, an id another entry uses, or a full manifest.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
inout Name: VisuString80 -- display name
input Id: UDINT -- [-] unique, > 0
output Result: BOOL -- TRUE while registered
local Path: VisuString255 -- sPath + '.vo_Visu'
local Suffix: VisuString15
local i: DINT
local k: DINT
local Found: BOOL
local Same: BOOL
@*)
Result := 0;
// Always report the contract version of the library actually running.
Manifest.nProtocolVersion := {{VISU_un_PROTOCOL_VERSION}};
{{SET_STRING Manifest.sLibraryVersion VISU_str_LIBRARY_VERSION}}
{{SET_STRING Suffix '.vo_Visu'}}
// 255: the length of a manifest entry's sPath.
IF Id > 0 AND Component.sPath.LEN > 0 AND Component.sPath.LEN + Suffix.LEN <= 255 THEN
    COP(Component.sPath, Path, 1);
    FOR k := 0 TO Suffix.LEN - 1 DO
        Path.DATA[Path.LEN + k] := Suffix.DATA[k];
    END_FOR;
    Path.LEN := Path.LEN + Suffix.LEN;

    // An existing entry with the same id must match exactly.
    Found := 0;
    i := 0;
    WHILE NOT Found AND i < Manifest.nCount AND i < {{VISU_un_MAX_MANIFEST_ENTRIES}} DO
        IF Manifest.aEntries[i].nId = Id THEN
            Found := 1;
        ELSE
            i := i + 1;
        END_IF;
    END_WHILE;
    IF Found THEN
        Same := Manifest.aEntries[i].eType = {{ComponentType}} AND Manifest.aEntries[i].sName.LEN = Name.LEN
            AND Manifest.aEntries[i].sPath.LEN = Path.LEN;
        k := 0;
        WHILE Same AND k < Name.LEN DO
            Same := Manifest.aEntries[i].sName.DATA[k] = Name.DATA[k];
            k := k + 1;
        END_WHILE;
        k := 0;
        WHILE Same AND k < Path.LEN DO
            Same := Manifest.aEntries[i].sPath.DATA[k] = Path.DATA[k];
            k := k + 1;
        END_WHILE;
        Result := Same;
    ELSIF Manifest.nCount < {{VISU_un_MAX_MANIFEST_ENTRIES}} THEN
        // A new entry.
        i := Manifest.nCount;
        Manifest.aEntries[i].nId := Id;
        Manifest.aEntries[i].eType := {{ComponentType}};
        COP(Name, Manifest.aEntries[i].sName, 1);
        COP(Path, Manifest.aEntries[i].sPath, 1);
        Manifest.nCount := Manifest.nCount + 1;
        Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
//@if Conveyor
        // A Logix tag has no initial value from the library: a new conveyor gets TwinCAT's bBody := TRUE here.
        Component.vo_Visu.stConfig.bBody := 1;
//@end
        Result := 1;
    END_IF;
    IF Result THEN
        Component.m_nId := Id;
    END_IF;
END_IF;
//@if Vision Sensor Station
// It may have no cyclic value of its own to report: this call, made every cycle, stamps its state.
{{TIMESTAMP Component.vo_Visu.stState.nTimestamp}}
//@end
