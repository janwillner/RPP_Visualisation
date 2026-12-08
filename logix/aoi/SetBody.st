(*@
types: Vision Sensor Station
description: Describes body Body (1-based), a solid the component is drawn from: standing on its bottom centre Pose in the component's frame and extending along its local +Z. The body count grows to Body. nConfigVersion counts up only when a value changes. Result FALSE outside 1..VISU_un_MAX_BODIES.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input Body: UINT -- [-] 1-based
input Shape: UINT -- E_VisuBodyShape: 0 BOX, 1 CYLINDER, 2 FRUSTUM
input Role: UINT -- E_VisuBodyRole, sets its look: 0 STRUCTURE, 1 SENSOR, 2 BEAM, 3 FIELD_OF_VIEW
inout Pose: ST_VisuPose -- bottom centre in the component's frame, not MCS
input Length: LREAL -- [mm] along the body's local X; a cylinder's diameter
input Width: LREAL -- [mm] along the body's local Y; a cylinder's diameter
input Height: LREAL -- [mm] along the body's local Z
input TopLength: LREAL -- [mm] top face of a FRUSTUM, 0 for other shapes
input TopWidth: LREAL -- [mm] top face of a FRUSTUM, 0 for other shapes
output Result: BOOL -- TRUE if set
local i: DINT
@*)
Result := 0;
IF Body > 0 AND Body <= {{VISU_un_MAX_BODIES}} THEN
    i := Body - 1;
    IF Body > Component.vo_Visu.stConfig.nBodyCount
        OR Component.vo_Visu.stConfig.aBodies[i].eShape <> Shape OR Component.vo_Visu.stConfig.aBodies[i].eRole <> Role
        OR Component.vo_Visu.stConfig.aBodies[i].stPose.fX <> Pose.fX OR Component.vo_Visu.stConfig.aBodies[i].stPose.fY <> Pose.fY
        OR Component.vo_Visu.stConfig.aBodies[i].stPose.fZ <> Pose.fZ OR Component.vo_Visu.stConfig.aBodies[i].stPose.fRx <> Pose.fRx
        OR Component.vo_Visu.stConfig.aBodies[i].stPose.fRy <> Pose.fRy OR Component.vo_Visu.stConfig.aBodies[i].stPose.fRz <> Pose.fRz
        OR Component.vo_Visu.stConfig.aBodies[i].fLength <> Length OR Component.vo_Visu.stConfig.aBodies[i].fWidth <> Width
        OR Component.vo_Visu.stConfig.aBodies[i].fHeight <> Height
        OR Component.vo_Visu.stConfig.aBodies[i].fTopLength <> TopLength OR Component.vo_Visu.stConfig.aBodies[i].fTopWidth <> TopWidth
    THEN
        Component.vo_Visu.stConfig.aBodies[i].eShape := Shape;
        Component.vo_Visu.stConfig.aBodies[i].eRole := Role;
        COP(Pose, Component.vo_Visu.stConfig.aBodies[i].stPose, 1);
        Component.vo_Visu.stConfig.aBodies[i].fLength := Length;
        Component.vo_Visu.stConfig.aBodies[i].fWidth := Width;
        Component.vo_Visu.stConfig.aBodies[i].fHeight := Height;
        Component.vo_Visu.stConfig.aBodies[i].fTopLength := TopLength;
        Component.vo_Visu.stConfig.aBodies[i].fTopWidth := TopWidth;
        IF Body > Component.vo_Visu.stConfig.nBodyCount THEN
            Component.vo_Visu.stConfig.nBodyCount := Body;
        END_IF;
        Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
    END_IF;
    Result := 1;
END_IF;
