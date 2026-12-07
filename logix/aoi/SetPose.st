(*@
types: Conveyor Delta Cartesian Vision Sensor Station
description: Sets the component's pose in the MCS; which point of it the pose is says the guide. nConfigVersion counts up only when the pose changes, so it may be called every cycle. Result TRUE if the pose changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
inout Pose: ST_VisuPose -- MCS
output Result: BOOL -- TRUE if the pose changed
@*)
Result := Component.vo_Visu.stConfig.stPose.fX <> Pose.fX OR Component.vo_Visu.stConfig.stPose.fY <> Pose.fY
    OR Component.vo_Visu.stConfig.stPose.fZ <> Pose.fZ OR Component.vo_Visu.stConfig.stPose.fRx <> Pose.fRx
    OR Component.vo_Visu.stConfig.stPose.fRy <> Pose.fRy OR Component.vo_Visu.stConfig.stPose.fRz <> Pose.fRz;
IF Result THEN
    COP(Pose, Component.vo_Visu.stConfig.stPose, 1);
    Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
END_IF;
