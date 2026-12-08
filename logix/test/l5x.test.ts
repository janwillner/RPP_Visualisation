import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { XMLParser } from "fast-xml-parser";
import { describe, expect, it } from "vitest";
import { MachineSchema, type ComponentType } from "@rpp/protocol";
import { COMPONENTS, mapConfig, mapState } from "../../apps/gateway/src/components";
import { LOGIX_MANIFEST_PATH, machinePath } from "../../apps/gateway/src/plc-contract";
import { mapPlc } from "../../apps/gateway/src/plc-mapping";
import { EXPORT_FILE, l5xFileName, libraryDir, readAoiSources } from "../src/generate";
import { CONTROLLER_TAGS, generateLibrary, libraryVersion } from "../src/l5x";

const exportXml = readFileSync(EXPORT_FILE, "utf8");
const files = generateLibrary(exportXml, readAoiSources());

/** What Studio 5000 would import: the data types and Add-On Instructions of an L5X. */
interface Member {
  Name: string;
  DataType: string;
  Dimension: string;
  Hidden: string;
  Target?: string;
  BitNumber?: string;
}
interface DataType {
  Name: string;
  Family: string;
  Members: { Member: Member[] };
}
/** The Add-On Instructions of an L5X: parameters, local tags, ST lines and what they depend on. */
interface Aoi {
  Name: string;
  Use?: string;
  Parameters: { Parameter: { Name: string; DataType: string; Usage: string; Required: string }[] };
  LocalTags?: { LocalTag: { Name: string; DataType: string }[] };
  Routines: { Routine: { STContent: { Line: { "#text"?: string }[] } } };
  Dependencies?: { Dependency: { Type: string; Name: string }[] };
}
interface Export {
  aoi: string;
  content: { TargetName: string; TargetType: string; ContainsContext: string };
  dataTypes: DataType[];
  aois: Aoi[];
}
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "", isArray: (n, _p, _l, isAttribute) =>
    !isAttribute && ["DataType", "Member", "AddOnInstructionDefinition", "Parameter", "LocalTag", "Line", "Dependency"].includes(n),
});
const exports: Export[] = files.map(({ aoi, l5x }) => {
  const content = parser.parse(l5x).RSLogix5000Content;
  return {
    aoi,
    content,
    dataTypes: content.Controller.DataTypes?.DataType ?? [],
    aois: content.Controller.AddOnInstructionDefinitions.AddOnInstructionDefinition,
  };
});
/** Every data type of the library, from whichever file holds it; the files agree on each (tested below). */
const byName = new Map(exports.flatMap((e) => e.dataTypes).map((t) => [t.Name, t]));
const dataTypes = [...byName.values()];

/** A tag of a type with every value zero, as the EtherNet/IP driver will report it: strings as text, BOOLs by name. */
function zero(type: string): unknown {
  const t = byName.get(type);
  if (!t) return 0;
  if (t.Family === "StringFamily") return "";
  const value: Record<string, unknown> = {};
  for (const m of t.Members.Member) {
    if (m.Hidden === "true") continue;
    value[m.Name] = Number(m.Dimension) > 0 ? Array.from({ length: Number(m.Dimension) }, () => zero(m.DataType)) : zero(m.DataType);
  }
  return value;
}

/** The container UDT of a component type, holding its contract structure in `vo_Visu`. */
const container = (kind: ComponentType) => `FB_Visu${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;

const LOGIX_TYPES = (Object.keys(COMPONENTS) as ComponentType[]).filter((k) => !k.startsWith("xts"));

describe("Syn_Visu L5X", () => {
  it.each(LOGIX_TYPES)("holds a %s the gateway can map", (kind) => {
    const visu = byName.get(container(kind))?.Members.Member.find((m) => m.Name === "vo_Visu");
    expect(visu?.DataType).toBe(COMPONENTS[kind].plcType);
    const raw = zero(COMPONENTS[kind].plcType) as { stConfig: unknown; stState: unknown };
    const config = mapConfig(kind, { id: 1, sourceId: "logix", name: "c" }, raw.stConfig);
    expect(() => mapState(config, raw.stState)).not.toThrow();
  });

  it("names the controller tags for the manifest and the machine entry where the gateway looks for them", () => {
    expect(CONTROLLER_TAGS).toMatchObject({
      [LOGIX_MANIFEST_PATH]: { type: "ST_VisuManifest" },
      [machinePath(LOGIX_MANIFEST_PATH)]: { type: "ST_VisuMachine" },
    });
    // Their types come with the AOIs that take them, so the application can create the tags.
    for (const { type } of Object.values(CONTROLLER_TAGS)) expect(byName.has(type), type).toBe(true);
    expect(() => mapPlc(MachineSchema, zero("ST_VisuMachine"))).not.toThrow();
  });

  it("holds every manifest member discovery reads", () => {
    const members = (type: string) => byName.get(type)?.Members.Member.map((m) => m.Name);
    // As ST_VisuManifest and ST_VisuManifestEntry in apps/gateway/src/plc-contract.ts.
    expect(members("ST_VisuManifest")).toEqual(
      expect.arrayContaining(["nProtocolVersion", "nConfigVersion", "sLibraryVersion", "nCount", "aEntries", "aMarkNames"]),
    );
    expect(members("ST_VisuManifestEntry")).toEqual(expect.arrayContaining(["nId", "eType", "sName", "sPath"]));
  });

  it("defines every data type in each file before a member uses it", () => {
    for (const e of exports) {
      const defined = new Set<string>(["BIT", "SINT", "INT", "DINT", "LINT", "REAL"]);
      for (const t of e.dataTypes) {
        for (const m of t.Members.Member) expect(defined, `${e.aoi}: ${t.Name}.${m.Name}`).toContain(m.DataType);
        defined.add(t.Name);
      }
    }
  });

  it("gives a data type the same definition in every file", () => {
    const xml = (t: DataType) => JSON.stringify(t);
    for (const t of exports.flatMap((e) => e.dataTypes)) expect(xml(t), t.Name).toBe(xml(byName.get(t.Name)!));
  });

  it("keeps every name a Logix identifier of at most 40 characters", () => {
    const names = [...dataTypes.flatMap((t) => [t.Name, ...t.Members.Member.map((m) => m.Name)]), ...Object.keys(CONTROLLER_TAGS)];
    for (const name of names) expect(name).toMatch(/^(?!.*__)[A-Za-z_][A-Za-z0-9_]{0,39}(?<!_)$/);
  });

  it("leaves out the XTS types", () => {
    expect(dataTypes.map((t) => t.Name).filter((n) => /Xts|Mover|TrackModule/.test(n))).toEqual([]);
  });

  it("holds no LREAL, which Studio 5000 rejects on import: TwinCAT's LREAL is a REAL", () => {
    for (const { aoi, l5x } of files) expect(l5x, aoi).not.toMatch(/DataType="LREAL"/);
    expect(byName.get("ST_VisuPose")?.Members.Member.find((m) => m.Name === "fX")?.DataType).toBe("REAL");
  });

  it("holds no unsigned type, which Studio 5000 rejects on import: each is the signed type of its size", () => {
    for (const { aoi, l5x } of files) expect(l5x, aoi).not.toMatch(/DataType="U(S|D|L)?INT"/);
    const member = (type: string, name: string) => byName.get(type)?.Members.Member.find((m) => m.Name === name)?.DataType;
    expect(member("ST_VisuManifestEntry", "nId")).toBe("DINT"); // UDINT
    expect(member("ST_VisuManifestEntry", "eType")).toBe("INT"); // an enum of base type UINT
    expect(member("ST_VisuManifest", "nCount")).toBe("INT"); // UINT
  });

  it("sizes arrays by the library's limits", () => {
    const member = (type: string, name: string) => byName.get(type)?.Members.Member.find((m) => m.Name === name);
    expect(member("ST_VisuConveyorState", "aProducts")?.Dimension).toBe("4800");
    expect(member("ST_VisuManifest", "aEntries")?.Dimension).toBe("32");
    expect(member("ST_VisuManifest", "aMarkNames")).toMatchObject({ DataType: "VisuString31", Dimension: "4" });
  });

  it("is the library in plc/library for the exported version, and nothing else is", () => {
    const dir = libraryDir(libraryVersion(exportXml));
    expect(readdirSync(dir).sort()).toEqual(files.map((f) => l5xFileName(f.aoi)).sort());
    for (const { aoi, l5x } of files) {
      // Git may check it out with CRLF line ends.
      expect(readFileSync(join(dir, l5xFileName(aoi)), "utf8").replace(/\r\n/g, "\n"), aoi).toBe(l5x);
    }
  });

  it("packs BOOLs into a hidden SINT as Studio 5000 does", () => {
    const members = byName.get("ST_VisuFault")!.Members.Member;
    const active = members.find((m) => m.Name === "bActive")!;
    expect(active).toMatchObject({ DataType: "BIT", BitNumber: "0" });
    expect(members.find((m) => m.Name === active.Target)).toMatchObject({ DataType: "SINT", Hidden: "true" });
  });

  it("names each hidden SINT after its position, as Studio 5000 exports do", () => {
    // In a v32 export of udtBit (BOOL, BOOL, BOOL, INT, BOOL) the hosts are ZZZZZZZZZZudtBit0 and ZZZZZZZZZZudtBit5.
    for (const t of dataTypes) {
      t.Members.Member.forEach((m, index) => {
        if (m.Hidden === "true") expect(m.Name).toBe(`ZZZZZZZZZZ${t.Name.slice(0, 10)}${index}`);
      });
    }
  });
});

/** Each file's target: every AOI of the library once. */
const aois: Aoi[] = exports.map((e) => e.aois.at(-1)!);
const aoiText = (a: Aoi) => a.Routines.Routine.STContent.Line.map((l) => l["#text"] ?? "").join("\n");

/**
 * The AOIs the method reference (docs/plc-library-guide.md, section 19.2) asks for: per table the Logix types it
 * applies to, so a base FB's methods become one AOI per concrete type (ADR 0026). XTS tables have none.
 */
function referenceAois(): string[] {
  const guide = readFileSync(new URL("../../docs/plc-library-guide.md", import.meta.url), "utf8");
  const section = guide.slice(guide.indexOf("### 19.2"), guide.indexOf("### 19.3"));
  const tables: [RegExp, string[]][] = [
    [/^All component FBs/, ["Conveyor", "Delta", "Cartesian", "Vision", "Sensor", "Station"]],
    [/_FB_VisuZoneComponent/, ["Delta", "Cartesian", "Vision", "Sensor", "Station"]],
    [/_FB_VisuRobot/, ["Delta", "Cartesian"]],
    [/_FB_VisuXtsTrack|^`_FB_VisuXts/, []],
    [/_FB_VisuBodyComponent/, ["Vision", "Sensor", "Station"]],
    [/^`_FB_VisuConveyor`/, ["Conveyor"]],
    [/^`_FB_VisuDelta`/, ["Delta"]],
    [/^`_FB_VisuCartesian`/, ["Cartesian"]],
    [/^`_FB_VisuVision`/, []], // its rows name their FB
    [/^`_FB_VisuMachine`/, ["Machine"]],
  ];
  const names = new Set<string>();
  let types: string[] = [];
  for (const line of section.split("\n")) {
    const table = tables.find(([heading]) => heading.test(line));
    if (table) types = table[1];
    if (!line.startsWith("| `")) continue;
    for (const [, fb, method] of line.matchAll(/`(?:_FB_Visu(\w+)\.)?m_(\w+)\(/g)) {
      for (const type of fb ? [fb] : types) names.add(`Visu${type}_${method}`);
    }
  }
  // The machine entry is the tag the AOIs take; nothing to register (ADR 0026).
  names.delete("VisuMachine_Register");
  return [...names, "Visu_GetVersion", "Visu_SetMarkName"].sort();
}

describe("Syn_Visu L5X Add-On Instructions", () => {
  it("has an AOI for every method of the method reference without XTS, and no other", () => {
    expect(aois.map((a) => a.Name).sort()).toEqual(referenceAois());
  });

  it("names every AOI, parameter and local tag as a Logix identifier of at most 40 characters", () => {
    const names = aois.flatMap((a) => [a.Name, ...a.Parameters.Parameter.map((p) => p.Name), ...(a.LocalTags?.LocalTag ?? []).map((t) => t.Name)]);
    for (const name of names) expect(name).toMatch(/^(?!.*__)[A-Za-z_][A-Za-z0-9_]{0,39}(?<!_)$/);
  });

  it("is one AOI export per AOI, named after it, with that AOI as its target", () => {
    for (const e of exports) {
      expect(e.content).toMatchObject({ TargetName: e.aoi, TargetType: "AddOnInstructionDefinition", ContainsContext: "true" });
      // Studio 5000 marks only the target; the AOIs it calls are context.
      expect(e.aois.map((a) => a.Use)).toEqual([...e.aois.slice(1).map(() => undefined), "Target"]);
      expect(e.aois.at(-1)!.Name).toBe(e.aoi);
    }
  });

  it("holds in each file every type and AOI its AOIs use, each before its use", () => {
    const atomic = ["BOOL", "SINT", "INT", "DINT", "LINT", "REAL"];
    for (const e of exports) {
      const defined = new Set<string>([...atomic, ...e.dataTypes.map((t) => t.Name)]);
      for (const a of e.aois) {
        const used = [...a.Parameters.Parameter, ...(a.LocalTags?.LocalTag ?? [])].map((p) => p.DataType);
        for (const type of used) expect(defined, `${e.aoi}: ${a.Name} uses ${type}`).toContain(type);
        for (const d of a.Dependencies?.Dependency ?? []) expect(defined, `${e.aoi}: ${a.Name} depends on ${d.Name}`).toContain(d.Name);
        defined.add(a.Name);
      }
    }
  });

  it("holds only what its target needs", () => {
    // Register needs the manifest but no other component's container.
    const register = exports.find((e) => e.aoi === "VisuDelta_Register")!;
    expect(register.dataTypes.map((t) => t.Name)).toContain("ST_VisuManifest");
    expect(register.dataTypes.map((t) => t.Name).filter((n) => n.startsWith("FB_Visu"))).toEqual(["FB_VisuDelta"]);
  });

  it("leaves no placeholder in the logic and closes every block", () => {
    for (const a of aois) {
      const text = aoiText(a).replace(/\/\/.*$/gm, "").replace(/\(\*[\s\S]*?\*\)/g, "");
      expect(text, a.Name).not.toMatch(/\{\{|\}\}/);
      for (const [open, close] of [["IF", "END_IF"], ["WHILE", "END_WHILE"], ["FOR", "END_FOR"], ["CASE", "END_CASE"]] as const) {
        const count = (word: string) => (text.match(new RegExp(`\\b${word}\\b`, "g")) ?? []).length;
        expect(count(open), `${a.Name}: ${open}`).toBe(count(close));
      }
    }
  });

  it("takes the component, or the machine entry, as its first parameter", () => {
    for (const a of aois.filter((a) => a.Name.startsWith("Visu") && !a.Name.startsWith("Visu_"))) {
      const first = a.Parameters.Parameter.find((p) => p.Name !== "EnableIn" && p.Name !== "EnableOut")!;
      const type = a.Name.slice(4, a.Name.indexOf("_"));
      expect(first, a.Name).toMatchObject({ Usage: "InOut", DataType: type === "Machine" ? "ST_VisuMachine" : `FB_Visu${type}` });
    }
  });
});
