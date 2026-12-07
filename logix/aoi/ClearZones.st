(*@
types: Delta Cartesian Vision Sensor Station
description: Removes all zones. Result TRUE if there were any.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
output Result: BOOL -- TRUE if there were zones
local Empty: ST_VisuZone -- never written: all zero
local i: DINT
@*)
Result := Component.vo_Visu.stConfig.nZoneCount > 0;
FOR i := 0 TO {{VISU_un_MAX_ZONES}} - 1 DO
    COP(Empty, Component.vo_Visu.stConfig.aZones[i], 1);
END_FOR;
Component.vo_Visu.stConfig.nZoneCount := 0;
IF Result THEN
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
