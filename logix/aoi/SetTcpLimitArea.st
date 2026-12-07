(*@
types: Delta Cartesian
description: Sets and activates the TCP limit area: an axis-aligned box around the TCP, its bounds relative to the TCP along the robot frame's axes; it moves with the TCP and never turns. Equal bounds make a flat box. nConfigVersion counts up only when a value changes. Result TRUE if anything changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input XMin: LREAL -- [mm] relative to the TCP
input XMax: LREAL -- [mm]
input YMin: LREAL -- [mm]
input YMax: LREAL -- [mm]
input ZMin: LREAL -- [mm] (below: negative)
input ZMax: LREAL -- [mm]
output Result: BOOL -- TRUE if anything changed
@*)
Result := NOT Component.vo_Visu.stConfig.stTcpLimitArea.bActive
    OR Component.vo_Visu.stConfig.stTcpLimitArea.fXMin <> XMin OR Component.vo_Visu.stConfig.stTcpLimitArea.fXMax <> XMax
    OR Component.vo_Visu.stConfig.stTcpLimitArea.fYMin <> YMin OR Component.vo_Visu.stConfig.stTcpLimitArea.fYMax <> YMax
    OR Component.vo_Visu.stConfig.stTcpLimitArea.fZMin <> ZMin OR Component.vo_Visu.stConfig.stTcpLimitArea.fZMax <> ZMax;
IF Result THEN
    Component.vo_Visu.stConfig.stTcpLimitArea.fXMin := XMin;
    Component.vo_Visu.stConfig.stTcpLimitArea.fXMax := XMax;
    Component.vo_Visu.stConfig.stTcpLimitArea.fYMin := YMin;
    Component.vo_Visu.stConfig.stTcpLimitArea.fYMax := YMax;
    Component.vo_Visu.stConfig.stTcpLimitArea.fZMin := ZMin;
    Component.vo_Visu.stConfig.stTcpLimitArea.fZMax := ZMax;
    Component.vo_Visu.stConfig.stTcpLimitArea.bActive := 1;
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
