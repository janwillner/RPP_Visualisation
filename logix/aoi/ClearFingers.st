(*@
types: Delta Cartesian
description: Removes the gripper definition. Result TRUE if there was one.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
output Result: BOOL -- TRUE if there were fingers
local Empty: ST_VisuFinger -- never written: all zero
local i: DINT
@*)
Result := Component.vo_Visu.stConfig.nFingerCount > 0;
FOR i := 0 TO {{VISU_un_MAX_FINGERS}} - 1 DO
    COP(Empty, Component.vo_Visu.stConfig.aFingers[i], 1);
END_FOR;
Component.vo_Visu.stConfig.nFingerCount := 0;
IF Result THEN
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
