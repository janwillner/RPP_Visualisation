(*@
types: Conveyor
description: Marks a product of the register to single it out, e.g. as a sample: it is drawn in the mark's colour. 0 removes the mark. The mark stays through SetProductState and MoveProduct; a product latched again enters unmarked. Name the marks with Visu_SetMarkName. Result FALSE for a mark above VISU_un_MAX_MARKS or a product not in the register.
input Id: UDINT -- [-] product id
input Mark: UINT -- [-] product mark 1..VISU_un_MAX_MARKS, 0 = none
output Result: BOOL -- TRUE if set
local Find: Visu{{Type}}_FindProduct
local i: DINT
local Now: LINT
local Epoch: LINT
@*)
Result := 0;
IF Mark <= {{VISU_un_MAX_MARKS}} THEN
    Visu{{Type}}_FindProduct(Find, Component, Id);
    i := Find.Index;
    IF i >= 0 THEN
        IF Component.vo_Visu.stState.aProducts[i].nMark <> Mark THEN
            Component.vo_Visu.stState.aProducts[i].nMark := Mark;
        GSV(WallClockTime, , CurrentValue, Now);
        Epoch := 946684800;
        Epoch := Epoch * 1000000;
        Component.vo_Visu.stState.nTimestamp := (Now - Epoch) * 1000;
        END_IF;
        Result := 1;
    END_IF;
END_IF;
