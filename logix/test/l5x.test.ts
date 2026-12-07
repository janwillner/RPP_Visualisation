import { readFileSync } from "node:fs";
import { XMLParser } from "fast-xml-parser";
import { describe, expect, it } from "vitest";
import { MachineSchema, type ComponentType } from "@rpp/protocol";
import { COMPONENTS, mapConfig, mapState } from "../../apps/gateway/src/components";
import { LOGIX_MANIFEST_PATH, machinePath } from "../../apps/gateway/src/plc-contract";
import { mapPlc } from "../../apps/gateway/src/plc-mapping";
import { EXPORT_FILE, l5xFile } from "../src/generate";
import { generateL5x, libraryVersion } from "../src/l5x";

const exportXml = readFileSync(EXPORT_FILE, "utf8");
const l5x = generateL5x(exportXml);

/** What Studio 5000 would import: the data types and controller tags of the L5X. */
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
const parsed = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "", isArray: (n, _p, _l, isAttribute) => !isAttribute && ["DataType", "Member", "Tag"].includes(n) }).parse(l5x);
const controller = parsed.RSLogix5000Content.Controller;
const dataTypes: DataType[] = controller.DataTypes.DataType;
const tags: { Name: string; DataType: string }[] = controller.Tags.Tag;
const byName = new Map(dataTypes.map((t) => [t.Name, t]));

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

  it("holds the manifest and the machine entry as controller tags", () => {
    expect(tags).toEqual(
      expect.arrayContaining([
        // Where the gateway looks for them on a Logix source.
        expect.objectContaining({ Name: LOGIX_MANIFEST_PATH, DataType: "ST_VisuManifest" }),
        expect.objectContaining({ Name: machinePath(LOGIX_MANIFEST_PATH), DataType: "ST_VisuMachine" }),
      ]),
    );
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

  it("defines every data type before a member uses it", () => {
    const defined = new Set<string>(["BIT", "SINT", "INT", "DINT", "LINT", "USINT", "UINT", "UDINT", "ULINT", "REAL", "LREAL"]);
    for (const t of dataTypes) {
      for (const m of t.Members.Member) expect(defined, `${t.Name}.${m.Name}`).toContain(m.DataType);
      defined.add(t.Name);
    }
  });

  it("keeps every name a Logix identifier of at most 40 characters", () => {
    const names = [...dataTypes.flatMap((t) => [t.Name, ...t.Members.Member.map((m) => m.Name)]), ...tags.map((t) => t.Name)];
    for (const name of names) expect(name).toMatch(/^(?!.*__)[A-Za-z_][A-Za-z0-9_]{0,39}(?<!_)$/);
  });

  it("leaves out the XTS types", () => {
    expect(dataTypes.map((t) => t.Name).filter((n) => /Xts|Mover|TrackModule/.test(n))).toEqual([]);
  });

  it("sizes arrays by the library's limits", () => {
    const member = (type: string, name: string) => byName.get(type)?.Members.Member.find((m) => m.Name === name);
    expect(member("ST_VisuConveyorState", "aProducts")?.Dimension).toBe("4800");
    expect(member("ST_VisuManifest", "aEntries")?.Dimension).toBe("32");
    expect(member("ST_VisuManifest", "aMarkNames")).toMatchObject({ DataType: "VisuString31", Dimension: "4" });
  });

  it("is the L5X in plc/library for the exported version", () => {
    // Git may check it out with CRLF line ends.
    expect(readFileSync(l5xFile(libraryVersion(exportXml)), "utf8").replace(/\r\n/g, "\n")).toBe(l5x);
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
