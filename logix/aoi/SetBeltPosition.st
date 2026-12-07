(*@
types: Conveyor
description: Sets the belt position: how far the belt surface has travelled, continuous (no modulo). Call once per cycle; it also stamps the state.
input Position: LREAL -- [mm]
output Result: BOOL -- always 1
local Now: LINT
local Epoch: LINT
@*)
Component.vo_Visu.stState.fBeltPosition := Position;
    GSV(WallClockTime, , CurrentValue, Now);
    Epoch := 946684800;
    Epoch := Epoch * 1000000;
    Component.vo_Visu.stState.nTimestamp := (Now - Epoch) * 1000;
Result := 1;
