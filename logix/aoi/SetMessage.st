(*@
types: Machine
description: Sets a machine message by its level: call it every cycle with Active = 1 while the condition lasts. A message that becomes active gets the current time; while active its severity, text and component follow the inputs. Once Active is 0 it is gone but stays listed until its place is needed. A new message is appended; in a full register the gone message that appeared earliest makes room. Result FALSE for Id = 0 and for a new active message while every listed one is active.
inout Machine: ST_VisuMachine -- the application's GVL_Visu_stMachine
input Id: UDINT -- [-] the application's number of the message, > 0
input Active: BOOL -- 1 while the message is active
input Severity: UINT -- E_VisuMessageSeverity: 0 INFO, 1 WARNING, 2 ERROR
inout Text: VisuString80 -- shown to the operator, empty = 'Message <id>'
input ComponentId: UDINT -- [-] manifest id of the component it is about, 0 = the whole machine
output Result: BOOL -- TRUE if set
local i: DINT
local Gone: DINT
local Found: BOOL
local GoneFound: BOOL
local Listed: BOOL
local Now: LINT
local Epoch: LINT
@*)
Result := 0;
IF Id > 0 THEN
    // The message's entry, if it is listed.
    Found := 0;
    i := 0;
    WHILE NOT Found AND i < Machine.nMessageCount AND i < {{VISU_un_MAX_MACHINE_MESSAGES}} DO
        IF Machine.aMessages[i].nId = Id THEN
            Found := 1;
        ELSE
            i := i + 1;
        END_IF;
    END_WHILE;

    IF NOT Active THEN
        // Cleared: a listed message is gone from now on; one not listed stays unlisted.
        IF Found THEN
            Machine.aMessages[i].bActive := 0;
        END_IF;
        Result := 1;
    ELSE
        Listed := Found;
        IF NOT Found THEN
            // A new message is appended. In a full register the gone one that appeared earliest makes room; its gap
            // closes, so the others keep their order. Without a gone one the new message is not listed.
            IF Machine.nMessageCount >= {{VISU_un_MAX_MACHINE_MESSAGES}} THEN
                GoneFound := 0;
                Gone := 0;
                FOR i := 0 TO {{VISU_un_MAX_MACHINE_MESSAGES}} - 1 DO
                    IF NOT Machine.aMessages[i].bActive THEN
                        IF NOT GoneFound OR Machine.aMessages[i].nTime < Machine.aMessages[Gone].nTime THEN
                            Gone := i;
                            GoneFound := 1;
                        END_IF;
                    END_IF;
                END_FOR;
                IF GoneFound THEN
                    FOR i := Gone TO {{VISU_un_MAX_MACHINE_MESSAGES}} - 2 DO
                        COP(Machine.aMessages[i + 1], Machine.aMessages[i], 1);
                    END_FOR;
                    Machine.nMessageCount := {{VISU_un_MAX_MACHINE_MESSAGES}} - 1;
                END_IF;
            END_IF;
            IF Machine.nMessageCount < {{VISU_un_MAX_MACHINE_MESSAGES}} THEN
                i := Machine.nMessageCount;
                Machine.aMessages[i].nId := Id;
                Machine.aMessages[i].bActive := 0;
                Machine.nMessageCount := Machine.nMessageCount + 1;
                Listed := 1;
            END_IF;
        END_IF;
        IF Listed THEN
            // Appearing, new or again: the message gets the current time; an active one keeps its time.
            IF NOT Machine.aMessages[i].bActive THEN
                GSV(WallClockTime, , CurrentValue, Now);
                Epoch := 946684800;
                Epoch := Epoch * 1000000;
                Machine.aMessages[i].nTime := (Now - Epoch) * 1000;
                Machine.aMessages[i].bActive := 1;
            END_IF;
            Machine.aMessages[i].eSeverity := Severity;
            COP(Text, Machine.aMessages[i].sText, 1);
            Machine.aMessages[i].nComponentId := ComponentId;
            Result := 1;
        END_IF;
    END_IF;
END_IF;
