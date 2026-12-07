(*@
types: Delta
description: Reports the robot's TCP: only the TCP (the gripper flange) is reported, the visualisation derives the arms from it. Call once per cycle; it also stamps the state.
inout ActualTcp: ST_VisuPosition -- MCS, effector centre (the gripper flange)
inout SetpointTcp: ST_VisuPosition -- MCS
output Result: BOOL -- always 1
local Now: LINT
local Epoch: LINT
@*)
COP(ActualTcp, Component.vo_Visu.stState.stActualTcp, 1);
COP(SetpointTcp, Component.vo_Visu.stState.stSetpointTcp, 1);
GSV(WallClockTime, , CurrentValue, Now);
Epoch := 946684800;
Epoch := Epoch * 1000000;
Component.vo_Visu.stState.nTimestamp := (Now - Epoch) * 1000;
Result := 1;
