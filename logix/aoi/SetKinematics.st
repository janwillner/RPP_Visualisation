(*@
types: Cartesian
description: Sets which axes the robot has. XYZ (default): rails, bridge, carriage and column. XZ: no Y axis, a fixed beam along the local X at the rail height. XY: no Z axis, the flange stays at ZMin. Result TRUE if anything changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input Axes: UINT -- E_VisuCartesianAxes: 0 XYZ, 1 XZ, 2 XY
output Result: BOOL -- TRUE if anything changed
@*)
Result := Component.vo_Visu.stConfig.eAxes <> Axes;
IF Result THEN
    Component.vo_Visu.stConfig.eAxes := Axes;
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
