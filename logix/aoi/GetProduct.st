(*@
types: Conveyor
description: Reads register entry Index and its current pose in the conveyor's coordinate system (latch pose moved along the belt by the belt travel since). Indices shift when products are removed; follow a product by its id. Result FALSE for an index beyond the register.
input Index: UINT -- [-] 0..ProductCount - 1
inout Product: ST_VisuProduct -- the entry
inout Pose: ST_VisuPlanarPose -- conveyor coordinate system, current bottom centre
output Result: BOOL -- TRUE if the entry exists
local i: DINT
@*)
Result := Index < Component.vo_Visu.stState.nProductCount;
IF Result THEN
    i := Index;
    COP(Component.vo_Visu.stState.aProducts[i], Product, 1);
    COP(Product.stLatchPose, Pose, 1);
    Pose.fX := Pose.fX + Component.vo_Visu.stState.fBeltPosition - Product.fLatchBeltPosition;
END_IF;
