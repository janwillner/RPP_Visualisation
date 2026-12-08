(*@
types: Delta
description: Sets the geometry; the pose (SetPose) is the base centre. Arm 1 lies along the base's local +X; arms 2 and 3 follow counter-clockwise (seen from above) at 120 deg each. Result TRUE if anything changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input BaseRadius: LREAL -- [mm] base centre to shoulder joint
input EffectorRadius: LREAL -- [mm] effector centre to lower-arm joint
input UpperArmLength: LREAL -- [mm]
input LowerArmLength: LREAL -- [mm]
output Result: BOOL -- TRUE if anything changed
@*)
Result := Component.vo_Visu.stConfig.fBaseRadius <> BaseRadius OR Component.vo_Visu.stConfig.fEffectorRadius <> EffectorRadius
    OR Component.vo_Visu.stConfig.fUpperArmLength <> UpperArmLength OR Component.vo_Visu.stConfig.fLowerArmLength <> LowerArmLength;
IF Result THEN
    Component.vo_Visu.stConfig.fBaseRadius := BaseRadius;
    Component.vo_Visu.stConfig.fEffectorRadius := EffectorRadius;
    Component.vo_Visu.stConfig.fUpperArmLength := UpperArmLength;
    Component.vo_Visu.stConfig.fLowerArmLength := LowerArmLength;
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
