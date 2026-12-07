(*@
types: Conveyor
description: Register index of the product with Id, -1 if not found. Looks it up in the product index by id, which it rebuilds first after the register was rearranged; searches linearly only if the index is too small.
input Id: UDINT -- [-] product id
output Index: DINT -- [-] register index, -1 = not found
local i: DINT
local Slot: DINT
local Probe: DINT
local Entry: DINT
local Inserted: BOOL
local Searching: BOOL
@*)
// A slot is the low bits of Id * 2654435761, as in TwinCAT; 14769 = 2654435761 MOD {{VISU_un_PRODUCT_INDEX_SIZE}}, so the
// product of the low bits gives them without a 32-bit overflow.
Index := -1;
IF NOT Component.m_bIndexFailed
    AND (NOT Component.m_bIndexValid OR Component.m_nIndexedCount <> Component.vo_Visu.stState.nProductCount)
THEN
    // Rebuild the index from the register, e.g. after products were removed and the register moved up.
    FLL(0, Component.m_aIndexSlot[0], {{VISU_un_PRODUCT_INDEX_SIZE}});
    Component.m_bIndexValid := 1;
    i := 0;
    WHILE Component.m_bIndexValid AND i < Component.vo_Visu.stState.nProductCount DO
        Slot := ((Component.vo_Visu.stState.aProducts[i].nId AND ({{VISU_un_PRODUCT_INDEX_SIZE}} - 1)) * 14769) AND ({{VISU_un_PRODUCT_INDEX_SIZE}} - 1);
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
        IF NOT Inserted THEN
            // The index is too small for the register: give up for good and search linearly.
            Component.m_bIndexValid := 0;
            Component.m_bIndexFailed := 1;
        END_IF;
        i := i + 1;
    END_WHILE;
    Component.m_nIndexedCount := Component.vo_Visu.stState.nProductCount;
END_IF;

IF Component.m_bIndexValid THEN
    Slot := ((Id AND ({{VISU_un_PRODUCT_INDEX_SIZE}} - 1)) * 14769) AND ({{VISU_un_PRODUCT_INDEX_SIZE}} - 1);
    Searching := 1;
    Probe := 0;
    WHILE Searching AND Probe < {{VISU_un_PRODUCT_INDEX_SIZE}} DO
        Entry := Component.m_aIndexSlot[Slot];
        IF Entry = 0 THEN
            Searching := 0;
        ELSE
            IF Entry <= Component.vo_Visu.stState.nProductCount THEN
                IF Component.vo_Visu.stState.aProducts[Entry - 1].nId = Id THEN
                    Index := Entry - 1;
                    Searching := 0;
                END_IF;
            END_IF;
            Slot := (Slot + 1) AND ({{VISU_un_PRODUCT_INDEX_SIZE}} - 1);
            Probe := Probe + 1;
        END_IF;
    END_WHILE;
ELSE
    i := 0;
    WHILE Index < 0 AND i < Component.vo_Visu.stState.nProductCount DO
        IF Component.vo_Visu.stState.aProducts[i].nId = Id THEN
            Index := i;
        END_IF;
        i := i + 1;
    END_WHILE;
END_IF;
