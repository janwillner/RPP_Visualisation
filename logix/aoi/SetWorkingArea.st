(*@
types: Delta
description: Sets the working area: a vertical cylinder in the robot frame with an optional cone below. Result TRUE if anything changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input Radius: LREAL -- [mm]
input ZMin: LREAL -- [mm] relative to the base (below the base: negative)
input ZMax: LREAL -- [mm] relative to the base
input ConeHeight: LREAL -- [mm] below ZMin; 0 = no cone
input ConeBottomRadius: LREAL -- [mm]
output Result: BOOL -- TRUE if anything changed
@*)
Result := Component.vo_Visu.stConfig.stWorkingArea.fRadius <> Radius
    OR Component.vo_Visu.stConfig.stWorkingArea.fZMin <> ZMin OR Component.vo_Visu.stConfig.stWorkingArea.fZMax <> ZMax
    OR Component.vo_Visu.stConfig.stWorkingArea.fConeHeight <> ConeHeight
    OR Component.vo_Visu.stConfig.stWorkingArea.fConeBottomRadius <> ConeBottomRadius;
IF Result THEN
    Component.vo_Visu.stConfig.stWorkingArea.fRadius := Radius;
    Component.vo_Visu.stConfig.stWorkingArea.fZMin := ZMin;
    Component.vo_Visu.stConfig.stWorkingArea.fZMax := ZMax;
    Component.vo_Visu.stConfig.stWorkingArea.fConeHeight := ConeHeight;
    Component.vo_Visu.stConfig.stWorkingArea.fConeBottomRadius := ConeBottomRadius;
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
