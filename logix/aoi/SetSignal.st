(*@
types: Sensor
description: Reports the sensor's signal: while 1, e.g. while a product interrupts the beam, the beam (body 2) lights up. Call once per cycle; it also stamps the state.
input Signal: BOOL -- 1: lit up
output Result: BOOL -- always 1
local SetBodyActive: Visu{{Type}}_SetBodyActive
@*)
Visu{{Type}}_SetBodyActive(SetBodyActive, Component, 2, Signal);
Result := SetBodyActive.Result;
