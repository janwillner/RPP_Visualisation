(*@
types: Conveyor Delta Cartesian Vision Sensor Station
description: Moves the component's coordinate system away from its pose, in its local frame; for a conveyor its belt coordinates then count from there. Result TRUE if anything changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input X: LREAL -- [mm] along the local X
input Y: LREAL -- [mm] along the local Y, 0 = none
input Z: LREAL -- [mm] along the local Z, 0 = none
output Result: BOOL -- TRUE if anything changed
@*)
Result := Component.vo_Visu.stConfig.stOriginShift.fX <> X OR Component.vo_Visu.stConfig.stOriginShift.fY <> Y
    OR Component.vo_Visu.stConfig.stOriginShift.fZ <> Z;
IF Result THEN
    Component.vo_Visu.stConfig.stOriginShift.fX := X;
    Component.vo_Visu.stConfig.stOriginShift.fY := Y;
    Component.vo_Visu.stConfig.stOriginShift.fZ := Z;
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
