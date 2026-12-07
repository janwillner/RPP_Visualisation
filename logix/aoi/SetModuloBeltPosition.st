(*@
types: Conveyor
description: Like SetBeltPosition, for a modulo axis: unwraps the position so the belt position stays continuous. Call once per cycle.
input ModuloPosition: LREAL -- [mm] in [0, ModuloPeriod)
input ModuloPeriod: LREAL -- [mm] <= 0 passes ModuloPosition through unchanged
input Reset: BOOL -- 1: restart the belt position at ModuloPosition
output Result: BOOL -- always 1
local Position: LREAL
local Delta: LREAL
local Now: LINT
local Epoch: LINT
@*)
IF Reset OR NOT Component.m_bModuloInitialised OR ModuloPeriod <= 0 THEN
    Position := ModuloPosition;
    Component.m_bModuloInitialised := 1;
ELSE
    Delta := ModuloPosition - Component.m_fLastModuloPosition;
    IF Delta > ModuloPeriod / 2 THEN
        Delta := Delta - ModuloPeriod;
    ELSIF Delta < -ModuloPeriod / 2 THEN
        Delta := Delta + ModuloPeriod;
    END_IF;
    Position := Component.vo_Visu.stState.fBeltPosition + Delta;
END_IF;
Component.m_fLastModuloPosition := ModuloPosition;
Component.vo_Visu.stState.fBeltPosition := Position;
    GSV(WallClockTime, , CurrentValue, Now);
    Epoch := 946684800;
    Epoch := Epoch * 1000000;
    Component.vo_Visu.stState.nTimestamp := (Now - Epoch) * 1000;
Result := 1;
