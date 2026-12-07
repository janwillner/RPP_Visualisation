(*@
types: Cartesian
description: Reports the axes' actual values (the flange) and the gripper. Call once per cycle; it also stamps the state.
input X: LREAL -- [mm]
input Y: LREAL -- [mm]
input Z: LREAL -- [mm]
input GripperActive: BOOL -- used only when no fingers are configured, else 0
output Result: BOOL -- always 1
local Now: LINT
local Epoch: LINT
@*)
Component.vo_Visu.stState.fX := X;
Component.vo_Visu.stState.fY := Y;
Component.vo_Visu.stState.fZ := Z;
Component.vo_Visu.stState.bGripperActive := GripperActive;
GSV(WallClockTime, , CurrentValue, Now);
Epoch := 946684800;
Epoch := Epoch * 1000000;
Component.vo_Visu.stState.nTimestamp := (Now - Epoch) * 1000;
Result := 1;
