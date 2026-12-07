(*@
types: Conveyor
description: A pose in the conveyor's coordinate system (from its pose moved by its origin shift, as GetProduct gives it) in the MCS, as the visualisation places it: the position through the conveyor's pose with its whole rotation, fRz about the MCS Z (exact for a level conveyor). The inverse of McsToBelt.
inout Pose: ST_VisuPlanarPose -- conveyor coordinate system
inout Converted: ST_VisuPlanarPose -- MCS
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
X := Component.vo_Visu.stConfig.stOriginShift.fX + Pose.fX;
Y := Component.vo_Visu.stConfig.stOriginShift.fY + Pose.fY;
Z := Component.vo_Visu.stConfig.stOriginShift.fZ + Pose.fZ;
Converted.fX := Component.vo_Visu.stConfig.stPose.fX + R[0] * X + R[1] * Y + R[2] * Z;
Converted.fY := Component.vo_Visu.stConfig.stPose.fY + R[3] * X + R[4] * Y + R[5] * Z;
Converted.fZ := Component.vo_Visu.stConfig.stPose.fZ + R[6] * X + R[7] * Y + R[8] * Z;
Converted.fRz := Component.vo_Visu.stConfig.stPose.fRz + Pose.fRz;
