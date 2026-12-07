(*@
types: Conveyor
description: Sets whether the belt is drawn as a body. A conveyor without one (0) shows only its products, zones and its axis. A conveyor starts with one: Register sets it when it adds the conveyor to the manifest. Result TRUE if anything changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input Visible: BOOL -- 1 = drawn as a body, 0 = a conveyor without one
output Result: BOOL -- TRUE if anything changed
@*)
Result := Component.vo_Visu.stConfig.bBody XOR Visible;
IF Result THEN
    Component.vo_Visu.stConfig.bBody := Visible;
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
