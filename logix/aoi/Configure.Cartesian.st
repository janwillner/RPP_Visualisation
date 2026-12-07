(*@
types: Cartesian
description: Sets strokes and rail height; the pose (SetPose) is the axis origin X = Y = 0 with Z up. Result TRUE if anything changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input XMin: LREAL -- [mm]
input XMax: LREAL -- [mm]
input YMin: LREAL -- [mm]
input YMax: LREAL -- [mm]
input ZMin: LREAL -- [mm]
input ZMax: LREAL -- [mm]
input RailHeight: LREAL -- [mm] top of the rails above the local origin
output Result: BOOL -- TRUE if anything changed
@*)
Result := Component.vo_Visu.stConfig.fXMin <> XMin OR Component.vo_Visu.stConfig.fXMax <> XMax
    OR Component.vo_Visu.stConfig.fYMin <> YMin OR Component.vo_Visu.stConfig.fYMax <> YMax
    OR Component.vo_Visu.stConfig.fZMin <> ZMin OR Component.vo_Visu.stConfig.fZMax <> ZMax
    OR Component.vo_Visu.stConfig.fRailHeight <> RailHeight;
IF Result THEN
    Component.vo_Visu.stConfig.fXMin := XMin;
    Component.vo_Visu.stConfig.fXMax := XMax;
    Component.vo_Visu.stConfig.fYMin := YMin;
    Component.vo_Visu.stConfig.fYMax := YMax;
    Component.vo_Visu.stConfig.fZMin := ZMin;
    Component.vo_Visu.stConfig.fZMax := ZMax;
    Component.vo_Visu.stConfig.fRailHeight := RailHeight;
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
