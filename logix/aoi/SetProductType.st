(*@
types: Conveyor
description: Adds a product type, or updates the one with the same id. A CYLINDER's length and width are its diameters. nConfigVersion counts up only when a value changes. Result FALSE for Id = 0 or a full list.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input Id: UDINT -- [-] referenced by LatchProduct's ProductType
input Length: LREAL -- [mm] along the conveying direction
input Width: LREAL -- [mm]
input Height: LREAL -- [mm]
input Shape: UINT -- E_VisuProductShape: 0 BOX, 1 CYLINDER, 2 ROUNDED_BOX
input CornerRadius: LREAL -- [mm] rounded vertical edges of a ROUNDED_BOX, 0 for other shapes
output Result: BOOL -- TRUE if set
local i: DINT
local Found: BOOL
@*)
Result := 0;
IF Id > 0 THEN
    Found := 0;
    i := 0;
    WHILE NOT Found AND i < Component.vo_Visu.stConfig.nProductTypeCount DO
        IF Component.vo_Visu.stConfig.aProductTypes[i].nId = Id THEN
            Found := 1;
        ELSE
            i := i + 1;
        END_IF;
    END_WHILE;
    IF i < {{VISU_un_MAX_PRODUCT_TYPES}} THEN
        IF NOT Found
            OR Component.vo_Visu.stConfig.aProductTypes[i].fLength <> Length
            OR Component.vo_Visu.stConfig.aProductTypes[i].fWidth <> Width
            OR Component.vo_Visu.stConfig.aProductTypes[i].fHeight <> Height
            OR Component.vo_Visu.stConfig.aProductTypes[i].eShape <> Shape
            OR Component.vo_Visu.stConfig.aProductTypes[i].fCornerRadius <> CornerRadius
        THEN
            Component.vo_Visu.stConfig.aProductTypes[i].nId := Id;
            Component.vo_Visu.stConfig.aProductTypes[i].fLength := Length;
            Component.vo_Visu.stConfig.aProductTypes[i].fWidth := Width;
            Component.vo_Visu.stConfig.aProductTypes[i].fHeight := Height;
            Component.vo_Visu.stConfig.aProductTypes[i].eShape := Shape;
            Component.vo_Visu.stConfig.aProductTypes[i].fCornerRadius := CornerRadius;
            IF NOT Found THEN
                Component.vo_Visu.stConfig.nProductTypeCount := Component.vo_Visu.stConfig.nProductTypeCount + 1;
            END_IF;
            Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
        END_IF;
        Result := 1;
    END_IF;
END_IF;
