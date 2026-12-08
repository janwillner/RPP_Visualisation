(*@
types: Delta Cartesian
description: Defines gripper finger Finger (1-based): a cylinder hanging from the finger's pose along its local -Z. The finger count grows to Finger; its place on the flange (SetFingerOffset) is kept. Result FALSE outside 1..VISU_un_MAX_FINGERS.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input Finger: UINT -- [-] 1-based, as a product's nFingerId
input Diameter: LREAL -- [mm]
input Height: LREAL -- [mm] along the finger's local -Z
output Result: BOOL -- TRUE if set
local i: DINT
@*)
Result := 0;
IF Finger > 0 AND Finger <= {{VISU_un_MAX_FINGERS}} THEN
    i := Finger - 1;
    IF Finger > Component.vo_Visu.stConfig.nFingerCount
        OR Component.vo_Visu.stConfig.aFingers[i].fDiameter <> Diameter
        OR Component.vo_Visu.stConfig.aFingers[i].fHeight <> Height
    THEN
        Component.vo_Visu.stConfig.aFingers[i].fDiameter := Diameter;
        Component.vo_Visu.stConfig.aFingers[i].fHeight := Height;
        IF Finger > Component.vo_Visu.stConfig.nFingerCount THEN
            Component.vo_Visu.stConfig.nFingerCount := Finger;
        END_IF;
        Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
    END_IF;
    Result := 1;
END_IF;
