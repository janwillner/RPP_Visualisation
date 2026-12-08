(*@
types: Cartesian
description: Reports the axes' actual values (the flange) and the gripper. Call once per cycle; it also stamps the state.
input X: REAL -- [mm]
input Y: REAL -- [mm]
input Z: REAL -- [mm]
input GripperActive: BOOL -- used only when no fingers are configured, else 0
output Result: BOOL -- always 1
@*)
Component.vo_Visu.stState.fX := X;
Component.vo_Visu.stState.fY := Y;
Component.vo_Visu.stState.fZ := Z;
Component.vo_Visu.stState.bGripperActive := GripperActive;
{{TIMESTAMP Component.vo_Visu.stState.nTimestamp}}
Result := 1;
