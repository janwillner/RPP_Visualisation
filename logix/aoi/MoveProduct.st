(*@
types: Conveyor
description: Puts a product of the register at a new pose (conveyor coordinate system) at the current belt position, e.g. while a mover pushes it faster than the belt runs. Call SetBeltPosition first in the cycle. Keeps its state and mark. Result FALSE if the product is not in the register.
input Id: UDINT -- [-] product id
inout Pose: ST_VisuPlanarPose -- conveyor coordinate system, bottom centre of the product now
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
    COP(Pose, Component.vo_Visu.stState.aProducts[i].stLatchPose, 1);
    Component.vo_Visu.stState.aProducts[i].fLatchBeltPosition := Component.vo_Visu.stState.fBeltPosition;
        GSV(WallClockTime, , CurrentValue, Now);
        Epoch := 946684800;
        Epoch := Epoch * 1000000;
        Component.vo_Visu.stState.nTimestamp := (Now - Epoch) * 1000;
END_IF;
