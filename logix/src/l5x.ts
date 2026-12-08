import { XMLParser } from "fast-xml-parser";
import { aoiDefinitions, type AoiDefinition, type AoiSource } from "./aoi";

/**
 * Builds the Logix library (ADR 0026) from a PLCopen XML export of Syn_Visu's DUTs and GVLs and the Logix ST of its
 * methods (`logix/aoi/`): the contract structures as UDTs with the TwinCAT names, a container UDT per component type and
 * the Add-On Instructions, as one AOI export per AOI: Studio 5000's "Import Add-On Instruction" takes each with the AOIs
 * it calls and the data types they use as its context. The manifest and the machine entry are controller tags the
 * application creates (`CONTROLLER_TAGS`): an AOI export holds no tags. XTS types are left out: only what the Logix
 * component types reach is generated.
 */
export function generateLibrary(exportXml: string, aoiSources: AoiSource[]): L5xFile[] {
  const plc = readExport(exportXml);
  const pathLength = stringLength(plc, "ST_VisuManifestEntry", "sPath");
  const structs = new Map<string, Variable[]>();
  const strings = new Set<number>();
  const visit = (type: PlcType): void => {
    if (type.kind === "string") strings.add(type.length);
    else if (type.kind === "array") visit(type.of);
    else if (type.kind === "derived" && !plc.enums.has(type.name) && !structs.has(type.name)) {
      const members = plc.structs.get(type.name);
      if (!members) throw new Error(`${type.name} is not in the export`);
      members.forEach((m) => visit(m.type));
      structs.set(type.name, members); // after its members' types: Studio 5000 needs them first
    }
  };
  const containers = Object.entries(CONTAINERS).map(([name, { contract, internal }]): [string, Variable[]] => [
    name,
    [
      { name: "vo_Visu", type: { kind: "derived", name: contract }, doc: "the contract structure the gateway reads" },
      { name: "sPath", type: { kind: "string", length: pathLength }, doc: "tag path of this component, set by the application, e.g. 'Infeed1' or 'Program:Line1.Infeed1'" },
      { name: "m_nId", type: { kind: "atomic", name: "UDINT" }, doc: "manifest id given to Register, 0 before; written by the AOIs" },
      ...internal,
    ],
  ]);
  containers.forEach(([, members]) => members.forEach((m) => visit(m.type)));
  Object.values(CONTROLLER_TAGS).forEach((t) => visit({ kind: "derived", name: t.type }));

  const toLogix = (type: PlcType): LogixType => {
    switch (type.kind) {
      case "atomic":
        return { dataType: logixAtomic(type.name), dimension: 0 };
      case "string":
        return { dataType: stringType(type.length), dimension: 0 };
      case "derived": {
        const base = plc.enums.get(type.name);
        return { dataType: base ? logixAtomic(base) : type.name, dimension: 0 };
      }
      case "array": {
        const of = toLogix(type.of);
        if (of.dimension > 0) throw new Error("arrays of arrays are not supported");
        return { dataType: of.dataType, dimension: plc.evaluate(type.upper) - plc.evaluate(type.lower) + 1 };
      }
    }
  };

  // In dependency order: a data type comes after the types of its members.
  const structures = [...structs, ...containers];
  const dataTypes = [
    ...[...strings].sort((a, b) => a - b).map((length) => ({ name: stringType(length), xml: stringDataType(length), uses: [] })),
    ...structures.map(([name, members]) => {
      const uses = libraryTypes(members.map((m) => toLogix(m.type).dataType));
      return { name, xml: structDataType(name, members, toLogix, uses), uses };
    }),
  ];
  function libraryTypes(types: string[]): string[] {
    const names = new Set<string>([...[...strings].map(stringType), ...structures.map(([name]) => name)]);
    return [...new Set(types)].filter((t) => names.has(t));
  }
  const aois = aoiDefinitions(aoiSources, {
    enumValue: (name) => plc.enumValues.get(name),
    constant: (name) => plc.constantText(name),
    version: plc.version,
  });
  const aoiByName = new Map(aois.map((a) => [a.name, a]));
  const typeByName = new Map(dataTypes.map((t) => [t.name, t]));
  const declared = (a: AoiDefinition) => libraryTypes([...a.parameters, ...a.locals].map((d) => d.dataType));
  const revision = plc.version.split(".").slice(0, 2).join(".");

  return aois.map((target) => {
    const called = new Set<string>();
    const call = (name: string) => {
      if (called.has(name)) return;
      called.add(name);
      aoiByName.get(name)!.dependencies.forEach(call);
    };
    call(target.name);
    const needed = new Set<string>();
    const need = (type: string) => {
      if (needed.has(type)) return;
      needed.add(type);
      typeByName.get(type)!.uses.forEach(need);
    };
    // aoiDefinitions puts callees first, so the target comes last, as in Studio 5000's exports.
    const context = aois.filter((a) => called.has(a.name));
    context.forEach((a) => declared(a).forEach(need));
    return {
      aoi: target.name,
      l5x: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<RSLogix5000Content SchemaRevision="1.0" SoftwareRevision="33.00" TargetName="${target.name}" TargetType="AddOnInstructionDefinition" TargetRevision="${revision} " ContainsContext="true" ExportOptions="References NoRawData L5KData DecoratedData Context Dependencies ForceProtectedEncoding AllProjDocTrans">
<Controller Use="Context" Name="Syn_Visu">
<DataTypes Use="Context">
${dataTypes
  .filter((t) => needed.has(t.name))
  .map((t) => t.xml)
  .join("\n")}
</DataTypes>
<AddOnInstructionDefinitions Use="Context">
${context.map((a) => aoiDefinition(a, revision, a === target, declared(a))).join("\n")}
</AddOnInstructionDefinitions>
</Controller>
</RSLogix5000Content>
`,
    };
  });
}

/** One file of the Logix library: the AOI export of one Add-On Instruction, to import on its own. */
export interface L5xFile {
  aoi: string;
  l5x: string;
}

/**
 * Studio 5000 rejects LREAL and the unsigned types when it imports the AOI exports: positions and dimensions become
 * REALs, unsigned integers the signed type of their size (ids and counts stay far below its limit).
 */
const LOGIX_ATOMIC: Record<string, string> = { LREAL: "REAL", USINT: "SINT", UINT: "INT", UDINT: "DINT", ULINT: "LINT" };
const logixAtomic = (name: string) => LOGIX_ATOMIC[name] ?? name;

/** The library's version as the export reports it, for the file name. */
export function libraryVersion(exportXml: string): string {
  return readExport(exportXml).version;
}

/**
 * Per Logix component type its container UDT: the contract structure in its `vo_Visu` and the internal data its AOIs
 * keep, as the TwinCAT FB keeps it in its own variables; no XTS (ADR 0026).
 */
const CONTAINERS: Record<string, { contract: string; internal: Variable[] }> = {
  FB_VisuConveyor: {
    contract: "ST_VisuConveyor",
    internal: [
      {
        name: "m_aIndexSlot",
        type: { kind: "array", lower: "0", upper: "(VISU_GlobalConst_Param.VISU_un_PRODUCT_INDEX_SIZE - 1)", of: { kind: "atomic", name: "UINT" } },
        doc: "product index: per slot the register index + 1 of a product whose id hashes there, 0 = free",
      },
      { name: "m_nIndexedCount", type: { kind: "atomic", name: "UINT" }, doc: "register entries the index holds" },
      { name: "m_bIndexValid", type: { kind: "atomic", name: "BOOL" }, doc: "the index matches the register" },
      { name: "m_bIndexFailed", type: { kind: "atomic", name: "BOOL" }, doc: "the index is too small for the register: search linearly" },
      { name: "m_fLastModuloPosition", type: { kind: "atomic", name: "REAL" }, doc: "[mm] modulo position of the previous cycle" },
      { name: "m_bModuloInitialised", type: { kind: "atomic", name: "BOOL" }, doc: "SetModuloBeltPosition has a previous position" },
    ],
  },
  FB_VisuDelta: { contract: "ST_VisuDelta", internal: [] },
  FB_VisuCartesian: { contract: "ST_VisuCartesian", internal: [] },
  FB_VisuVision: { contract: "ST_VisuDetector", internal: [] },
  FB_VisuSensor: { contract: "ST_VisuDetector", internal: [] },
  FB_VisuStation: { contract: "ST_VisuStation", internal: [] },
};

/**
 * The controller tags the application creates for the library: GVL_Visu's members, named without the GVL Logix does
 * not have. Their types come with the AOIs that take them (Register, the machine's AOIs).
 */
export const CONTROLLER_TAGS: Record<string, { type: string; doc: string }> = {
  GVL_Visu_stManifest: { type: "ST_VisuManifest", doc: "the components this controller registers; where the gateway starts" },
  GVL_Visu_stMachine: { type: "ST_VisuMachine", doc: "run state, simulation mode and machine messages" },
};

type PlcType =
  | { kind: "atomic"; name: string }
  | { kind: "string"; length: number }
  | { kind: "derived"; name: string }
  | { kind: "array"; lower: string; upper: string; of: PlcType };

interface Variable {
  name: string;
  type: PlcType;
  doc: string | undefined;
}

/** A member's Logix data type and array size (0 = no array). */
interface LogixType {
  dataType: string;
  dimension: number;
}

interface PlcExport {
  structs: Map<string, Variable[]>;
  /** Enumerations by name with their base type: Logix has none and stores the value. */
  enums: Map<string, string>;
  /** Enumeration values by `E_Enum.VALUE`. */
  enumValues: Map<string, number>;
  /** A GVL constant's initial value as written in TwinCAT, by its name with or without its GVL. */
  constantText(name: string): string | undefined;
  evaluate(expression: string): number;
  version: string;
}

type Node = Record<string, unknown>;

function readExport(xml: string): PlcExport {
  const doc = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    isArray: (name) => ["dataType", "variable", "globalVars", "dimension"].includes(name),
  }).parse(xml) as Node;
  const structs = new Map<string, Variable[]>();
  const enums = new Map<string, string>();
  const enumValues = new Map<string, number>();
  for (const dt of findAll(doc, "dataType")) {
    const base = dt.baseType as Node;
    if (base.struct) structs.set(dt["@name"] as string, ((base.struct as Node).variable as Node[]).map(variable));
    else if (base.enum) {
      const e = base.enum as Node;
      enums.set(dt["@name"] as string, Object.keys(e.baseType as Node)[0]!);
      const values = (e.values as Node).value as Node | Node[];
      for (const v of Array.isArray(values) ? values : [values]) enumValues.set(`${dt["@name"]}.${v["@name"]}`, Number(v["@value"]));
    }
  }
  const constants = new Map<string, string>();
  for (const gvl of findAll(doc, "globalVars")) {
    for (const v of (gvl.variable as Node[] | undefined) ?? []) {
      const value = ((v.initialValue as Node | undefined)?.simpleValue as Node | undefined)?.["@value"];
      if (value !== undefined) constants.set(`${gvl["@name"]}.${v["@name"]}`, String(value));
    }
  }
  const constant = (name: string) => {
    const value = constants.get(name);
    if (value === undefined) throw new Error(`constant ${name} is not in the export`);
    return value;
  };
  const evaluate = (expression: string): number => {
    const arithmetic = expression.replace(/[A-Za-z_]\w*\.[A-Za-z_]\w*/g, constant);
    if (!/^[\d\s()+*-]+$/.test(arithmetic)) throw new Error(`cannot evaluate array bound ${expression}`);
    return Function(`return (${arithmetic});`)() as number;
  };
  const constantText = (name: string) =>
    constants.get(name) ?? [...constants].find(([key]) => key.endsWith(`.${name}`))?.[1];
  return {
    structs,
    enums,
    enumValues,
    constantText,
    evaluate,
    version: constant("VISU_GlobalConst.VISU_str_LIBRARY_VERSION").replace(/'/g, ""),
  };
}

function findAll(node: unknown, key: string): Node[] {
  if (typeof node !== "object" || node === null) return [];
  if (Array.isArray(node)) return node.flatMap((n) => findAll(n, key));
  return Object.entries(node).flatMap(([k, v]) => (k === key ? (v as Node[]) : findAll(v, key)));
}

function variable(v: Node): Variable {
  const text = ((v.documentation as Node | undefined)?.xhtml as Node | undefined)?.["#text"];
  return { name: v["@name"] as string, type: plcType(v.type as Node), doc: typeof text === "string" ? text.replace(/\s+/g, " ").trim() : undefined };
}

function plcType(node: Node): PlcType {
  const [kind, value] = Object.entries(node)[0] as [string, Node];
  if (kind === "derived") return { kind, name: value["@name"] as string };
  if (kind === "string") return { kind, length: Number(value["@length"]) };
  if (kind === "array") {
    const [dimension, ...more] = value.dimension as Node[];
    if (more.length > 0) throw new Error("Logix UDT members have one dimension only");
    return { kind, lower: String(dimension!["@lower"]), upper: String(dimension!["@upper"]), of: plcType(value.baseType as Node) };
  }
  return { kind: "atomic", name: kind };
}

function stringLength(plc: PlcExport, struct: string, member: string): number {
  const type = plc.structs.get(struct)?.find((m) => m.name === member)?.type;
  if (type?.kind !== "string") throw new Error(`${struct}.${member} is not a string`);
  return type.length;
}

/** A Logix string type per TwinCAT STRING(n); named for the library, so it cannot clash with a project's own. */
const stringType = (length: number) => `VisuString${length}`;

function stringDataType(length: number): string {
  return `<DataType Name="${stringType(length)}" Family="StringFamily" Class="User">
<Members>
<Member Name="LEN" DataType="DINT" Dimension="0" Radix="Decimal" Hidden="false" ExternalAccess="Read/Write"/>
<Member Name="DATA" DataType="SINT" Dimension="${length}" Radix="ASCII" Hidden="false" ExternalAccess="Read/Write"/>
</Members>
</DataType>`;
}

const ATOMIC_RADIX: Record<string, string> = { REAL: "Float" };

/** A UDT as Studio 5000 exports it: its members, then the library's data types they use (`uses`). */
function structDataType(name: string, members: Variable[], toLogix: (t: PlcType) => LogixType, uses: string[]): string {
  const lines: string[] = [];
  const attributes = `ExternalAccess="Read/Write"`;
  let host: { name: string; bits: number } | undefined;
  for (const m of members) {
    const { dataType, dimension } = toLogix(m.type);
    if (dataType === "BOOL") {
      if (dimension > 0) throw new Error(`${name}.${m.name}: BOOL arrays are not supported`);
      // Consecutive BOOLs share a hidden SINT, eight to one, named ZZZZZZZZZZ + the type's start + its position
      // among the members, as Studio 5000 names them in its own exports.
      if (!host || host.bits === 8) {
        host = { name: `ZZZZZZZZZZ${name.slice(0, 10)}${lines.length}`, bits: 0 };
        lines.push(`<Member Name="${host.name}" DataType="SINT" Dimension="0" Radix="Decimal" Hidden="true" ${attributes}/>`);
      }
      lines.push(member(`<Member Name="${m.name}" DataType="BIT" Dimension="0" Radix="Decimal" Hidden="false" Target="${host.name}" BitNumber="${host.bits++}" ${attributes}`, m.doc));
      continue;
    }
    host = undefined;
    const radix = dataType in ATOMIC_RADIX ? ATOMIC_RADIX[dataType] : /^U?[SDL]?INT$/.test(dataType) ? "Decimal" : "NullType";
    lines.push(member(`<Member Name="${m.name}" DataType="${dataType}" Dimension="${dimension}" Radix="${radix}" Hidden="false" ${attributes}`, m.doc));
  }
  return [
    `<DataType Name="${name}" Family="NoFamily" Class="User">`,
    "<Members>",
    ...lines,
    "</Members>",
    ...dependencies(uses.map((t): [string, string] => ["DataType", t])),
    "</DataType>",
  ].join("\n");
}

/**
 * An Add-On Instruction as Studio 5000 exports it: its parameters, local tags, ST routine `Logic` and dependencies, the
 * AOIs it calls and the library's data types it declares (`types`). Only the export's target carries `Use="Target"`.
 */
function aoiDefinition(a: AoiDefinition, revision: string, target: boolean, types: string[]): string {
  const radix = (dataType: string) => (dataType === "REAL" ? "Float" : /^(BOOL|U?[SDL]?INT)$/.test(dataType) ? "Decimal" : "NullType");
  const system = (name: string, usage: string, text: string) =>
    `<Parameter Name="${name}" TagType="Base" DataType="BOOL" Usage="${usage}" Radix="Decimal" Required="false" Visible="false" ` +
    `ExternalAccess="Read Only">\n${description(text)}</Parameter>`;
  const parameters = a.parameters.map((p) => {
    const common = `Name="${p.name}" TagType="Base" DataType="${p.dataType}" Usage="${p.usage}"`;
    const open =
      p.usage === "InOut"
        ? `<Parameter ${common} Required="true" Visible="true" Constant="false"`
        : p.usage === "Input"
          ? `<Parameter ${common} Radix="${radix(p.dataType)}" Required="true" Visible="true" ExternalAccess="Read/Write"`
          : `<Parameter ${common} Radix="${radix(p.dataType)}" Required="false" Visible="true" ExternalAccess="Read Only"`;
    return p.description ? `${open}>\n${description(p.description)}</Parameter>` : `${open}/>`;
  });
  const locals = a.locals.map((l) => {
    const dimensions = l.dimension > 0 ? ` Dimensions="${l.dimension}"` : "";
    const open = `<LocalTag Name="${l.name}" DataType="${l.dataType}"${dimensions} Radix="${radix(l.dataType)}" ExternalAccess="None"`;
    return l.description ? `${open}>\n${description(l.description)}</LocalTag>` : `${open}/>`;
  });
  const lines = a.lines.map((line, i) => `<Line Number="${i}">${cdata(line)}</Line>`);
  return [
    `<AddOnInstructionDefinition${target ? ' Use="Target"' : ""} Name="${a.name}" Revision="${revision}" ExecutePrescan="false" ExecutePostscan="false" ` +
      `ExecuteEnableInFalse="false" SoftwareRevision="v33.00">`,
    description(a.description).trimEnd(),
    "<Parameters>",
    system("EnableIn", "Input", "Enable Input - System Defined Parameter"),
    system("EnableOut", "Output", "Enable Output - System Defined Parameter"),
    ...parameters,
    "</Parameters>",
    ...(locals.length > 0 ? ["<LocalTags>", ...locals, "</LocalTags>"] : []),
    '<Routines>\n<Routine Name="Logic" Type="ST">\n<STContent>',
    ...lines,
    "</STContent>\n</Routine>\n</Routines>",
    ...dependencies([
      ...a.dependencies.map((d): [string, string] => ["AddOnInstructionDefinition", d]),
      ...types.map((t): [string, string] => ["DataType", t]),
    ]),
    "</AddOnInstructionDefinition>",
  ].join("\n");
}

/** A `Dependencies` element of [type, name] pairs; none without any. */
function dependencies(list: [string, string][]): string[] {
  if (list.length === 0) return [];
  return ["<Dependencies>", ...list.map(([type, name]) => `<Dependency Type="${type}" Name="${name}"/>`), "</Dependencies>"];
}

function member(open: string, doc: string | undefined): string {
  return doc ? `${open}>\n${description(doc)}</Member>` : `${open}/>`;
}

const description = (text: string) => `<Description>\n${cdata(text)}\n</Description>\n`;

const cdata = (text: string) => `<![CDATA[${text.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
