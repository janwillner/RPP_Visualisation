(*@
types: Delta Cartesian
description: Removes the TCP limit area. Result TRUE if there was one.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
output Result: BOOL -- TRUE if it was active
local Empty: ST_VisuLimitArea -- never written: all zero
@*)
Result := Component.vo_Visu.stConfig.stTcpLimitArea.bActive;
IF Result
    OR Component.vo_Visu.stConfig.stTcpLimitArea.fXMin <> 0 OR Component.vo_Visu.stConfig.stTcpLimitArea.fXMax <> 0
    OR Component.vo_Visu.stConfig.stTcpLimitArea.fYMin <> 0 OR Component.vo_Visu.stConfig.stTcpLimitArea.fYMax <> 0
    OR Component.vo_Visu.stConfig.stTcpLimitArea.fZMin <> 0 OR Component.vo_Visu.stConfig.stTcpLimitArea.fZMax <> 0
THEN
    COP(Empty, Component.vo_Visu.stConfig.stTcpLimitArea, 1);
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
