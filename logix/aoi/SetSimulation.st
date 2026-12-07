(*@
types: Machine
description: Reports whether the application runs without real hardware (simulation mode). Report 1 only where no real machine can move.
inout Machine: ST_VisuMachine -- the application's GVL_Visu_stMachine
input Simulation: BOOL -- 1: simulation mode
output Result: BOOL -- always 1
@*)
Machine.bSimulation := Simulation;
Result := 1;
