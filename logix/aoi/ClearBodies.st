(*@
types: Vision Sensor Station
description: Removes all bodies, also those Configure described. Result TRUE if there were any.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
output Result: BOOL -- TRUE if there were bodies
local Empty: ST_VisuBody -- never written: all zero
local i: DINT
@*)
Result := Component.vo_Visu.stConfig.nBodyCount > 0;
FOR i := 0 TO {{VISU_un_MAX_BODIES}} - 1 DO
    COP(Empty, Component.vo_Visu.stConfig.aBodies[i], 1);
    Component.vo_Visu.stState.aBodyStates[i].bActive := 0;
END_FOR;
Component.vo_Visu.stConfig.nBodyCount := 0;
IF Result THEN
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
