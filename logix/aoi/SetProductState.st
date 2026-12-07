(*@
types: Conveyor
description: Changes a product's state and names the client that changed it: the robot that is assigned to, picks, places or releases it, the station that rejects it. The state before is kept as ePreviousState when the state changes. The product keeps its mark. Result FALSE if the product is not in the register.
input Id: UDINT -- [-] product id
input State: UINT -- E_VisuProductState
input ClientId: UDINT -- [-] manifest id of the client making the change, 0 = none
input MoverId: UDINT -- [-] mover carrying the product, 0 = none (XTS only)
input FingerId: UDINT -- [-] gripper finger (1-based) the product hangs from while picked, 0 = the flange
output Result: BOOL -- TRUE if the product is in the register
local Find: Visu{{Type}}_FindProduct
local i: DINT
local Now: LINT
local Epoch: LINT
@*)
Visu{{Type}}_FindProduct(Find, Component, Id);
i := Find.Index;
Result := i >= 0;
IF Result THEN
    IF Component.vo_Visu.stState.aProducts[i].eState <> State THEN
        Component.vo_Visu.stState.aProducts[i].ePreviousState := Component.vo_Visu.stState.aProducts[i].eState;
    END_IF;
    Component.vo_Visu.stState.aProducts[i].eState := State;
    Component.vo_Visu.stState.aProducts[i].nLastClientId := ClientId;
    Component.vo_Visu.stState.aProducts[i].nMoverId := MoverId;
    Component.vo_Visu.stState.aProducts[i].nFingerId := FingerId;
        GSV(WallClockTime, , CurrentValue, Now);
        Epoch := 946684800;
        Epoch := Epoch * 1000000;
        Component.vo_Visu.stState.nTimestamp := (Now - Epoch) * 1000;
END_IF;
