(*@
types: Conveyor
description: Housekeeping: drops invalid entries and products that have travelled beyond BeltX (along the conveyor from its start). Products a robot is working on (ASSIGNED or PICKED) are kept wherever they are. The entries that stay keep their order.
input BeltX: LREAL -- [mm] e.g. belt length + some margin so missed products stay visible briefly
output Count: UINT -- [-] products removed
local Total: DINT
local Read: DINT
local Write: DINT
local Stays: BOOL
local Now: LINT
local Epoch: LINT
@*)
Total := Component.vo_Visu.stState.nProductCount;
Write := 0;
FOR Read := 0 TO Total - 1 DO
    // Belt X from the belt start: the latch pose counts from the origin shift and moves with the belt travel.
    Stays := Component.vo_Visu.stState.aProducts[Read].bValid
        AND (Component.vo_Visu.stConfig.stOriginShift.fX + Component.vo_Visu.stState.aProducts[Read].stLatchPose.fX
                + Component.vo_Visu.stState.fBeltPosition - Component.vo_Visu.stState.aProducts[Read].fLatchBeltPosition <= BeltX
            OR Component.vo_Visu.stState.aProducts[Read].eState = {{E_VisuProductState.ASSIGNED}}
            OR Component.vo_Visu.stState.aProducts[Read].eState = {{E_VisuProductState.PICKED}});
    IF Stays THEN
        IF Write <> Read THEN
            COP(Component.vo_Visu.stState.aProducts[Read], Component.vo_Visu.stState.aProducts[Write], 1);
        END_IF;
        Write := Write + 1;
    END_IF;
END_FOR;
Count := Total - Write;
IF Write < Total THEN
    FOR Read := Write TO Total - 1 DO
        Component.vo_Visu.stState.aProducts[Read].bValid := 0;
    END_FOR;
    Component.vo_Visu.stState.nProductCount := Write;
    Component.m_bIndexValid := 0;
        GSV(WallClockTime, , CurrentValue, Now);
        Epoch := 946684800;
        Epoch := Epoch * 1000000;
        Component.vo_Visu.stState.nTimestamp := (Now - Epoch) * 1000;
END_IF;
