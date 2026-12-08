(*@
name: Visu_SetMarkName
description: Names a product mark for the whole controller in the manifest, e.g. 1 = 'Sample': the visualisation shows the name with a marked product (VisuConveyor_SetProductMark). An empty name leaves the mark unnamed. nConfigVersion counts up only when the name changes, so it may be called every cycle. Result TRUE if the name changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input Mark: UINT -- [-] product mark 1..VISU_un_MAX_MARKS
inout Name: VisuString31 -- what the mark means, empty = unnamed
output Result: BOOL -- TRUE if the name changed
local i: DINT
local k: DINT
local Same: BOOL
@*)
Result := 0;
IF Mark > 0 AND Mark <= {{VISU_un_MAX_MARKS}} THEN
    // aMarkNames counts from 0 in Logix, marks from 1.
    i := Mark - 1;
    Same := Manifest.aMarkNames[i].LEN = Name.LEN;
    k := 0;
    WHILE Same AND k < Name.LEN DO
        Same := Manifest.aMarkNames[i].DATA[k] = Name.DATA[k];
        k := k + 1;
    END_WHILE;
    IF NOT Same THEN
        COP(Name, Manifest.aMarkNames[i], 1);
        Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
        Result := 1;
    END_IF;
END_IF;
