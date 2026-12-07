(*@
types: Delta Cartesian
description: Reports finger Finger (1-based): the pose of its frame (centre of its top face), absolute in the MCS, and whether it grips. Call once per cycle per configured finger. A finger never reported is drawn at its offset on the flange. Result FALSE outside 1..VISU_un_MAX_FINGERS.
input Finger: UINT -- [-] 1-based
inout Pose: ST_VisuPose -- MCS
input Active: BOOL -- 1 while the finger grips
output Result: BOOL -- TRUE if set
local i: DINT
@*)
Result := Finger > 0 AND Finger <= {{VISU_un_MAX_FINGERS}};
IF Result THEN
    i := Finger - 1;
    COP(Pose, Component.vo_Visu.stState.aFingerStates[i].stPose, 1);
    Component.vo_Visu.stState.aFingerStates[i].bActive := Active;
    Component.vo_Visu.stState.aFingerStates[i].bPoseReported := 1;
END_IF;
