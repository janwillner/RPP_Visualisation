(*@
types: Vision Sensor Station
description: Reports whether body Body (1-based) is active: it then lights up, e.g. an interrupted beam, a field of view while the camera triggers, a reject unit's pusher while it rejects. Also stamps the state. Result FALSE outside 1..VISU_un_MAX_BODIES.
input Body: UINT -- [-] 1-based
input Active: BOOL -- 1: lit up
output Result: BOOL -- TRUE if set
local i: DINT
local Now: LINT
local Epoch: LINT
@*)
Result := Body > 0 AND Body <= {{VISU_un_MAX_BODIES}};
IF Result THEN
    i := Body - 1;
    Component.vo_Visu.stState.aBodyStates[i].bActive := Active;
    GSV(WallClockTime, , CurrentValue, Now);
    Epoch := 946684800;
    Epoch := Epoch * 1000000;
    Component.vo_Visu.stState.nTimestamp := (Now - Epoch) * 1000;
END_IF;
