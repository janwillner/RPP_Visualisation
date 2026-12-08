(*@
types: Vision Sensor Station
description: Reports whether body Body (1-based) is active: it then lights up, e.g. an interrupted beam, a field of view while the camera triggers, a reject unit's pusher while it rejects. Also stamps the state. Result FALSE outside 1..VISU_un_MAX_BODIES.
input Body: UINT -- [-] 1-based
input Active: BOOL -- 1: lit up
output Result: BOOL -- TRUE if set
local i: DINT
@*)
Result := Body > 0 AND Body <= {{VISU_un_MAX_BODIES}};
IF Result THEN
    i := Body - 1;
    Component.vo_Visu.stState.aBodyStates[i].bActive := Active;
    {{TIMESTAMP Component.vo_Visu.stState.nTimestamp}}
END_IF;
