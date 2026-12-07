(*@
types: Conveyor Delta Cartesian Vision Sensor Station
description: Sets or clears the component's fault: drawn red with the message while active. It stays until cleared with Active = 0 and an empty message.
inout Message: VisuString80 -- shown to the operator; empty shows 'Fault'
input Active: BOOL -- 1: fault active
output Result: BOOL -- always 1
@*)
Component.vo_Visu.stState.stFault.bActive := Active;
COP(Message, Component.vo_Visu.stState.stFault.sMessage, 1);
Result := 1;
