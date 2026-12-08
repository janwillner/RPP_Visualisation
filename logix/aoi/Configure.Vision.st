(*@
types: Vision
description: Describes bodies 1 to 3 around the lens, whose pose SetPose sets (looking along its local -Z): the housing above the lens, the lens and the field of view, a frustum from the lens down to the working distance, FieldLength x FieldWidth there. Result TRUE if anything changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input FieldLength: LREAL -- [mm] field of view at the working distance, along the local X
input FieldWidth: LREAL -- [mm] field of view at the working distance, along the local Y
input WorkingDistance: LREAL -- [mm] from the lens to the field of view, e.g. the belt surface
output Result: BOOL -- TRUE if anything changed
local SetBody: Visu{{Type}}_SetBody
local Pose: ST_VisuPose
local Distance: LREAL
local Before: UDINT
@*)
// Housing 100 x 80 x 140 mm, lens 50 mm across and 60 mm long, as in TwinCAT.
Before := Manifest.nConfigVersion;
Distance := WorkingDistance;
IF Distance < 0 THEN
    Distance := 0;
END_IF;
Pose.fZ := 60;
Visu{{Type}}_SetBody(SetBody, Component, Manifest, 1, {{E_VisuBodyShape.BOX}}, {{E_VisuBodyRole.STRUCTURE}}, Pose, 100, 80, 140, 0, 0);
Pose.fZ := 0;
Visu{{Type}}_SetBody(SetBody, Component, Manifest, 2, {{E_VisuBodyShape.CYLINDER}}, {{E_VisuBodyRole.SENSOR}}, Pose, 50, 50, 60, 0, 0);
Pose.fZ := -Distance;
Visu{{Type}}_SetBody(SetBody, Component, Manifest, 3, {{E_VisuBodyShape.FRUSTUM}}, {{E_VisuBodyRole.FIELD_OF_VIEW}}, Pose,
    FieldLength, FieldWidth, Distance, 50, 50);
Result := Manifest.nConfigVersion <> Before;
