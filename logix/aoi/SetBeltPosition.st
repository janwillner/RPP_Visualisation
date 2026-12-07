(*@
types: Conveyor
description: Sets the belt position: how far the belt surface has travelled, continuous (no modulo). Call once per cycle; it also stamps the state.
input Position: LREAL -- [mm]
output Result: BOOL -- always 1
@*)
Component.vo_Visu.stState.fBeltPosition := Position;
{{TIMESTAMP Component.vo_Visu.stState.nTimestamp}}
Result := 1;
