(*@
types: Delta Cartesian
description: Places finger Finger (1-based, defined with SetFinger) on the gripper flange (ADR 0018): the position of its frame in the flange frame and its rotation about the flange's Z. While no pose is reported for it (SetFingerState), it is drawn there. Result FALSE for a finger outside 1..the finger count.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input Finger: UINT -- [-] 1-based
input X: LREAL -- [mm] along the flange's X
input Y: LREAL -- [mm] along the flange's Y
input Z: LREAL -- [mm] along the flange's Z (towards the product: negative)
input Rz: LREAL -- [deg] about the flange's Z
output Result: BOOL -- TRUE if the finger exists
local i: DINT
@*)
Result := 0;
IF Finger > 0 AND Finger <= Component.vo_Visu.stConfig.nFingerCount THEN
    i := Finger - 1;
    IF Component.vo_Visu.stConfig.aFingers[i].stOffset.fX <> X OR Component.vo_Visu.stConfig.aFingers[i].stOffset.fY <> Y
        OR Component.vo_Visu.stConfig.aFingers[i].stOffset.fZ <> Z OR Component.vo_Visu.stConfig.aFingers[i].stOffset.fRz <> Rz
    THEN
        Component.vo_Visu.stConfig.aFingers[i].stOffset.fX := X;
        Component.vo_Visu.stConfig.aFingers[i].stOffset.fY := Y;
        Component.vo_Visu.stConfig.aFingers[i].stOffset.fZ := Z;
        Component.vo_Visu.stConfig.aFingers[i].stOffset.fRz := Rz;
        Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
    END_IF;
    Result := 1;
END_IF;
