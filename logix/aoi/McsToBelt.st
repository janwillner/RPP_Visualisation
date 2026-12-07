(*@
types: Conveyor
description: An MCS pose in the conveyor's coordinate system (from its pose moved by its origin shift), as LatchProduct and MoveProduct take it, e.g. where a camera saw a product: the position through the conveyor's pose with its whole rotation, fRz about the MCS Z (exact for a level conveyor). The inverse of BeltToMcs.
inout Pose: ST_VisuPlanarPose -- MCS
inout Converted: ST_VisuPlanarPose -- conveyor coordinate system
local R: LREAL[9] -- [-] rotation of the conveyor's pose, row by row
local Cx: LREAL
local Sx: LREAL
local Cy: LREAL
local Sy: LREAL
local Cz: LREAL
local Sz: LREAL
local X: LREAL
local Y: LREAL
local Z: LREAL
@*)
Cx := COS(Component.vo_Visu.stConfig.stPose.fRx * {{VISU_lr_DEG_TO_RAD}});
Sx := SIN(Component.vo_Visu.stConfig.stPose.fRx * {{VISU_lr_DEG_TO_RAD}});
Cy := COS(Component.vo_Visu.stConfig.stPose.fRy * {{VISU_lr_DEG_TO_RAD}});
Sy := SIN(Component.vo_Visu.stConfig.stPose.fRy * {{VISU_lr_DEG_TO_RAD}});
Cz := COS(Component.vo_Visu.stConfig.stPose.fRz * {{VISU_lr_DEG_TO_RAD}});
Sz := SIN(Component.vo_Visu.stConfig.stPose.fRz * {{VISU_lr_DEG_TO_RAD}});
// The rotation of the conveyor's pose, row by row: R = Rz(fRz) * Ry(fRy) * Rx(fRx), as the contract defines it.
R[0] := Cz * Cy;
R[1] := Cz * Sy * Sx - Sz * Cx;
R[2] := Cz * Sy * Cx + Sz * Sx;
R[3] := Sz * Cy;
R[4] := Sz * Sy * Sx + Cz * Cx;
R[5] := Sz * Sy * Cx - Cz * Sx;
R[6] := -Sy;
R[7] := Cy * Sx;
R[8] := Cy * Cx;
X := Pose.fX - Component.vo_Visu.stConfig.stPose.fX;
Y := Pose.fY - Component.vo_Visu.stConfig.stPose.fY;
Z := Pose.fZ - Component.vo_Visu.stConfig.stPose.fZ;
// The transposed rotation turns the MCS offset into the belt's local frame.
Converted.fX := R[0] * X + R[3] * Y + R[6] * Z - Component.vo_Visu.stConfig.stOriginShift.fX;
Converted.fY := R[1] * X + R[4] * Y + R[7] * Z - Component.vo_Visu.stConfig.stOriginShift.fY;
Converted.fZ := R[2] * X + R[5] * Y + R[8] * Z - Component.vo_Visu.stConfig.stOriginShift.fZ;
Converted.fRz := Pose.fRz - Component.vo_Visu.stConfig.stPose.fRz;
