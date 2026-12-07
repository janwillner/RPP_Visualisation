(*@
types: Conveyor
description: Adds a product at the current belt position; call SetBeltPosition first in the cycle, or give the belt position at the latch moment. A product arriving enters as DETECTED, naming the client that latched it; one a robot puts down enters as PLACED with that robot. Its previous state is the state it enters in; it enters unmarked.
input Id: UDINT -- [-] unique on this conveyor, > 0
inout LatchPose: ST_VisuPlanarPose -- conveyor coordinate system (from its origin shift), bottom centre at the latch moment
input ProductType: UDINT -- [-] id given to SetProductType
input LatchBeltPosition: LREAL -- [mm] used only if UseLatchBeltPosition, else 0
input UseLatchBeltPosition: BOOL -- 0: latch at the current belt position
input State: UINT -- E_VisuProductState: DETECTED for a product arriving, PLACED for a product put down by a robot
input ClientId: UDINT -- [-] manifest id of the client that latched it or put it down, 0 = none
output Result: BOOL -- TRUE if added
local Find: Visu{{Type}}_FindProduct
local i: DINT
local Slot: DINT
local Probe: DINT
local Inserted: BOOL
local Now: LINT
local Epoch: LINT
@*)
Result := 0;
i := Component.vo_Visu.stState.nProductCount;
IF Id > 0 AND i < {{VISU_un_MAX_PRODUCTS}} THEN
    Visu{{Type}}_FindProduct(Find, Component, Id);
    IF Find.Index < 0 THEN
        Component.vo_Visu.stState.aProducts[i].nId := Id;
        Component.vo_Visu.stState.aProducts[i].bValid := 1;
        COP(LatchPose, Component.vo_Visu.stState.aProducts[i].stLatchPose, 1);
        IF UseLatchBeltPosition THEN
            Component.vo_Visu.stState.aProducts[i].fLatchBeltPosition := LatchBeltPosition;
        ELSE
            Component.vo_Visu.stState.aProducts[i].fLatchBeltPosition := Component.vo_Visu.stState.fBeltPosition;
        END_IF;
        Component.vo_Visu.stState.aProducts[i].eState := State;
        Component.vo_Visu.stState.aProducts[i].ePreviousState := State;
        Component.vo_Visu.stState.aProducts[i].nLastClientId := ClientId;
        Component.vo_Visu.stState.aProducts[i].nMoverId := 0;
        Component.vo_Visu.stState.aProducts[i].nFingerId := 0;
        Component.vo_Visu.stState.aProducts[i].nProductType := ProductType;
        Component.vo_Visu.stState.aProducts[i].nMark := 0;
        Component.vo_Visu.stState.nProductCount := i + 1;
        // FindProduct brought the index up to the register; the new entry joins it.
        IF Component.m_bIndexValid AND Component.m_nIndexedCount = i THEN
            Slot := ((Id AND ({{VISU_un_PRODUCT_INDEX_SIZE}} - 1)) * 14769) AND ({{VISU_un_PRODUCT_INDEX_SIZE}} - 1);
            Inserted := 0;
            Probe := 0;
            WHILE NOT Inserted AND Probe < {{VISU_un_PRODUCT_INDEX_SIZE}} DO
                IF Component.m_aIndexSlot[Slot] = 0 THEN
                    Component.m_aIndexSlot[Slot] := i + 1;
                    Inserted := 1;
                ELSE
                    Slot := (Slot + 1) AND ({{VISU_un_PRODUCT_INDEX_SIZE}} - 1);
                    Probe := Probe + 1;
                END_IF;
            END_WHILE;
            IF Inserted THEN
                Component.m_nIndexedCount := i + 1;
            ELSE
                Component.m_bIndexValid := 0;
                Component.m_bIndexFailed := 1;
            END_IF;
        END_IF;
    GSV(WallClockTime, , CurrentValue, Now);
    Epoch := 946684800;
    Epoch := Epoch * 1000000;
    Component.vo_Visu.stState.nTimestamp := (Now - Epoch) * 1000;
        Result := 1;
    END_IF;
END_IF;
