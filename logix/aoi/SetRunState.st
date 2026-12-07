(*@
types: Machine
description: Reports what the machine is doing (stopped, starting, running, stopping, fault) with a text, e.g. why it is in a fault. Call it every cycle.
inout Machine: ST_VisuMachine -- the application's GVL_Visu_stMachine
input RunState: UINT -- E_VisuRunState: 0 STOPPED, 1 STARTING, 2 RUNNING, 3 STOPPING, 4 FAULT
inout Text: VisuString80 -- what the application says about it, empty = nothing
output Result: BOOL -- always 1
@*)
Machine.eRunState := RunState;
COP(Text, Machine.sRunStateText, 1);
Result := 1;
