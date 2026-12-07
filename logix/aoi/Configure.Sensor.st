(*@
types: Sensor
description: Describes body 1, the head, whose pose SetPose sets, and body 2, the beam: a thin cylinder from the head along its local +Y, BeamLength long. Result TRUE if anything changed.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input BeamLength: LREAL -- [mm] e.g. across the belt to the reflector
output Result: BOOL -- TRUE if anything changed
local SetBody: Visu{{Type}}_SetBody
local Pose: ST_VisuPose
local Length: LREAL
local Before: UDINT
@*)
// Head 30 x 40 x 60 mm, beam 8 mm across, as in TwinCAT.
Before := Manifest.nConfigVersion;
Length := BeamLength;
IF Length < 0 THEN
    Length := 0;
END_IF;
Pose.fY := 0;
Pose.fZ := -30;
Pose.fRx := 0;
Visu{{Type}}_SetBody(SetBody, Component, Manifest, 1, {{E_VisuBodyShape.BOX}}, {{E_VisuBodyRole.SENSOR}}, Pose, 30, 40, 60, 0, 0);
// The beam stands on the head's face, turned so that its local +Z runs along the head's +Y.
Pose.fY := 20;
Pose.fZ := 0;
Pose.fRx := -90;
Visu{{Type}}_SetBody(SetBody, Component, Manifest, 2, {{E_VisuBodyShape.CYLINDER}}, {{E_VisuBodyRole.BEAM}}, Pose, 8, 8, Length, 0, 0);
Result := Manifest.nConfigVersion <> Before;
