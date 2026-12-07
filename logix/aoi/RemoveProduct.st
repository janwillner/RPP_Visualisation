(*@
types: Conveyor
description: Removes a product from the register; the entries behind it move up. Result FALSE if it is not in the register.
input Id: UDINT -- [-] product id
output Result: BOOL -- TRUE if removed
local Find: Visu{{Type}}_FindProduct
local i: DINT
local Last: DINT
local Now: LINT
local Epoch: LINT
@*)
Visu{{Type}}_FindProduct(Find, Component, Id);
Result := Find.Index >= 0;
IF Result THEN
    Last := Component.vo_Visu.stState.nProductCount - 1;
    // Entry by entry: a copy within one array must not overlap itself.
    FOR i := Find.Index TO Last - 1 DO
        COP(Component.vo_Visu.stState.aProducts[i + 1], Component.vo_Visu.stState.aProducts[i], 1);
    END_FOR;
    Component.vo_Visu.stState.aProducts[Last].bValid := 0;
    Component.vo_Visu.stState.nProductCount := Last;
    Component.m_bIndexValid := 0;
        GSV(WallClockTime, , CurrentValue, Now);
        Epoch := 946684800;
        Epoch := Epoch * 1000000;
        Component.vo_Visu.stState.nTimestamp := (Now - Epoch) * 1000;
END_IF;
