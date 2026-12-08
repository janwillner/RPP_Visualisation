(*@
types: Conveyor
description: Number of products in the register; valid indices for GetProduct are 0..Count - 1.
output Count: INT -- [-]
@*)
Count := Component.vo_Visu.stState.nProductCount;
