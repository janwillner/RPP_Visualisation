(*@
types: Delta Cartesian
description: Sets and activates the limit area: an axis-aligned box in the robot frame (relative to its pose) that further restricts the working area. Equal bounds make a flat box. nConfigVersion counts up only when a value changes. Result TRUE if anything changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input XMin: REAL -- [mm] in the robot frame
input XMax: REAL -- [mm]
input YMin: REAL -- [mm]
input YMax: REAL -- [mm]
input ZMin: REAL -- [mm] (below: negative)
input ZMax: REAL -- [mm]
output Result: BOOL -- TRUE if anything changed
@*)
Result := NOT Component.vo_Visu.stConfig.stLimitArea.bActive
    OR Component.vo_Visu.stConfig.stLimitArea.fXMin <> XMin OR Component.vo_Visu.stConfig.stLimitArea.fXMax <> XMax
    OR Component.vo_Visu.stConfig.stLimitArea.fYMin <> YMin OR Component.vo_Visu.stConfig.stLimitArea.fYMax <> YMax
    OR Component.vo_Visu.stConfig.stLimitArea.fZMin <> ZMin OR Component.vo_Visu.stConfig.stLimitArea.fZMax <> ZMax;
IF Result THEN
    Component.vo_Visu.stConfig.stLimitArea.fXMin := XMin;
    Component.vo_Visu.stConfig.stLimitArea.fXMax := XMax;
    Component.vo_Visu.stConfig.stLimitArea.fYMin := YMin;
    Component.vo_Visu.stConfig.stLimitArea.fYMax := YMax;
    Component.vo_Visu.stConfig.stLimitArea.fZMin := ZMin;
    Component.vo_Visu.stConfig.stLimitArea.fZMax := ZMax;
    Component.vo_Visu.stConfig.stLimitArea.bActive := 1;
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
