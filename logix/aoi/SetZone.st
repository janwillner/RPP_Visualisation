(*@
types: Delta Cartesian Vision Sensor Station
description: Sets zone Zone (1-based): a stretch of a conveyor that belongs to this component. StartX = EndX is a line across the belt; StartY = EndY spans the whole belt width. The zone count grows to Zone; set the zones in order. nConfigVersion counts up only when a value changes. Result FALSE for ConveyorId = 0 or Zone outside 1..VISU_un_MAX_ZONES.
inout Manifest: ST_VisuManifest -- the application's GVL_Visu_stManifest
input Zone: UINT -- [-] 1-based
input ConveyorId: UDINT -- [-] manifest id of the conveyor
input StartX: LREAL -- [mm] along the conveyor from its origin (belt coordinates, not MCS)
input EndX: LREAL -- [mm] along the conveyor from its origin
input AllocationOffset: LREAL -- [mm] before EndX up to which products may be allocated; 0 = no limit
input CcsOffset: LREAL -- [mm] along the conveyor from its origin: the component's conveyor coordinate system
input StartY: LREAL -- [mm] across the conveyor from its origin: one side of the zone
input EndY: LREAL -- [mm] the other side; = StartY for the whole belt width
output Result: BOOL -- TRUE if set
local i: DINT
local Changed: BOOL
@*)
Result := 0;
IF ConveyorId > 0 AND Zone > 0 AND Zone <= {{VISU_un_MAX_ZONES}} THEN
    i := Zone - 1;
    Changed := Zone > Component.vo_Visu.stConfig.nZoneCount
        OR Component.vo_Visu.stConfig.aZones[i].nConveyorId <> ConveyorId
        OR Component.vo_Visu.stConfig.aZones[i].fStart <> StartX
        OR Component.vo_Visu.stConfig.aZones[i].fEnd <> EndX
        OR Component.vo_Visu.stConfig.aZones[i].fAllocationOffset <> AllocationOffset
        OR Component.vo_Visu.stConfig.aZones[i].fCcsOffset <> CcsOffset
        OR Component.vo_Visu.stConfig.aZones[i].fStartY <> StartY
        OR Component.vo_Visu.stConfig.aZones[i].fEndY <> EndY;
    IF Changed THEN
        Component.vo_Visu.stConfig.aZones[i].nConveyorId := ConveyorId;
        Component.vo_Visu.stConfig.aZones[i].fStart := StartX;
        Component.vo_Visu.stConfig.aZones[i].fEnd := EndX;
        Component.vo_Visu.stConfig.aZones[i].fAllocationOffset := AllocationOffset;
        Component.vo_Visu.stConfig.aZones[i].fCcsOffset := CcsOffset;
        Component.vo_Visu.stConfig.aZones[i].fStartY := StartY;
        Component.vo_Visu.stConfig.aZones[i].fEndY := EndY;
        IF Zone > Component.vo_Visu.stConfig.nZoneCount THEN
            Component.vo_Visu.stConfig.nZoneCount := Zone;
        END_IF;
        Manifest.nConfigVersion := Manifest.nConfigVersion + 1;
    END_IF;
    Result := 1;
END_IF;
