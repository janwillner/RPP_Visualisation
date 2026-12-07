(*@
types: Conveyor
description: Sets the belt's size; its pose (SetPose) is the belt start on the belt surface, local +X the conveying direction. Result TRUE if anything changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input Length: LREAL -- [mm]
input Width: LREAL -- [mm]
output Result: BOOL -- TRUE if anything changed
@*)
Result := Component.vo_Visu.stConfig.fLength <> Length OR Component.vo_Visu.stConfig.fWidth <> Width;
IF Result THEN
    Component.vo_Visu.stConfig.fLength := Length;
    Component.vo_Visu.stConfig.fWidth := Width;
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
