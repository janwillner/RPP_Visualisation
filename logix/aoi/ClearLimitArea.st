(*@
types: Delta Cartesian
description: Removes the limit area. Result TRUE if there was one.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
output Result: BOOL -- TRUE if it was active
local Empty: ST_VisuLimitArea -- never written: all zero
@*)
Result := Component.vo_Visu.stConfig.stLimitArea.bActive;
IF Result
    OR Component.vo_Visu.stConfig.stLimitArea.fXMin <> 0 OR Component.vo_Visu.stConfig.stLimitArea.fXMax <> 0
    OR Component.vo_Visu.stConfig.stLimitArea.fYMin <> 0 OR Component.vo_Visu.stConfig.stLimitArea.fYMax <> 0
    OR Component.vo_Visu.stConfig.stLimitArea.fZMin <> 0 OR Component.vo_Visu.stConfig.stLimitArea.fZMax <> 0
THEN
    COP(Empty, Component.vo_Visu.stConfig.stLimitArea, 1);
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
