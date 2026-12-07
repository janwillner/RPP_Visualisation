(*@
name: Visu_GetVersion
description: The version of the Logix library at runtime, the same as Syn_Visu's of TwinCAT.
input VersionElement: INT -- [-] 1 = major, 2 = minor, 3 = revision
output Value: UINT -- [-] the element, 65535 for another VersionElement
@*)
CASE VersionElement OF
    1: Value := {{VERSION_MAJOR}};
    2: Value := {{VERSION_MINOR}};
    3: Value := {{VERSION_PATCH}};
ELSE
    Value := 65535;
END_CASE;
