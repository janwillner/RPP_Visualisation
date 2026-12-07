import { XMLParser } from "fast-xml-parser";

/**
 * Builds the L5X of the Logix library (ADR 0026) from a PLCopen XML export of Syn_Visu's DUTs and GVLs: the contract
 * structures as UDTs with the TwinCAT names, a container UDT per component type and the manifest and machine entry as
 * controller tags, packed as one rung to import with all of them as its context. XTS types are left out: only what the
 * Logix component types reach is generated.
 */
export function generateL5x(exportXml: string): string {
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
  const containers = Object.entries(CONTAINERS).map(([name, contract]): [string, Variable[]] => [
    name,
    [
      { name: "vo_Visu", type: { kind: "derived", name: contract }, doc: "the contract structure the gateway reads" },
      { name: "sPath", type: { kind: "string", length: pathLength }, doc: "tag path of this component, set by the application, e.g. 'Infeed1' or 'Program:Line1.Infeed1'" },
    ],
  ]);
  containers.forEach(([, members]) => members.forEach((m) => visit(m.type)));
  Object.values(TAGS).forEach((t) => visit({ kind: "derived", name: t.type }));

  const toLogix = (type: PlcType): LogixType => {
    switch (type.kind) {
      case "atomic":
        return { dataType: type.name, dimension: 0 };
      case "string":
        return { dataType: stringType(type.length), dimension: 0 };
      case "derived": {
        const base = plc.enums.get(type.name);
        return { dataType: base ?? type.name, dimension: 0 };
      }
      case "array": {
        const of = toLogix(type.of);
        if (of.dimension > 0) throw new Error("arrays of arrays are not supported");
        return { dataType: of.dataType, dimension: plc.evaluate(type.upper) - plc.evaluate(type.lower) + 1 };
      }
    }
  };

  const dataTypes = [
    ...[...strings].sort((a, b) => a - b).map(stringDataType),
    ...[...structs, ...containers].map(([name, members]) => structDataType(name, members, toLogix)),
  ];
  const tags = Object.entries(TAGS).map(
    ([name, t]) =>
      `<Tag Name="${name}" TagType="Base" DataType="${t.type}" Constant="false" ExternalAccess="Read/Write">\n` +
      `${description(t.doc)}</Tag>`,
  );
  const rungComment =
    `Syn_Visu ${plc.version} (protocol ${plc.protocol}) for Logix: importing this rung adds the contract data types, ` +
    "the component data types FB_Visu... and the tags GVL_Visu_stManifest and GVL_Visu_stMachine.";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<RSLogix5000Content SchemaRevision="1.0" SoftwareRevision="33.00" TargetType="Rung" TargetCount="1" ContainsContext="true" ExportOptions="References NoRawData L5KData DecoratedData Context Dependencies ForceProtectedEncoding AllProjDocTrans">
<Controller Use="Context" Name="Syn_Visu">
<DataTypes Use="Context">
${dataTypes.join("\n")}
</DataTypes>
<Tags Use="Context">
${tags.join("\n")}
</Tags>
<Programs Use="Context">
<Program Use="Context" Name="MainProgram" TestEdits="false" MainRoutineName="MainRoutine" Disabled="false" UseAsFolder="false">
<Routines Use="Context">
<Routine Use="Context" Name="MainRoutine" Type="RLL">
<RLLContent Use="Context">
<Rung Use="Target" Number="0" Type="N">
<Comment>${cdata(rungComment)}</Comment>
<Text>${cdata("NOP();")}</Text>
</Rung>
</RLLContent>
</Routine>
</Routines>
</Program>
</Programs>
</Controller>
</RSLogix5000Content>
`;
}

/** The library's version as the export reports it, for the file name. */
export function libraryVersion(exportXml: string): string {
  return readExport(exportXml).version;
}

/** Per Logix component type its container UDT and the contract structure in its `vo_Visu`; no XTS (ADR 0026). */
const CONTAINERS: Record<string, string> = {
  FB_VisuConveyor: "ST_VisuConveyor",
  FB_VisuDelta: "ST_VisuDelta",
  FB_VisuCartesian: "ST_VisuCartesian",
  FB_VisuVision: "ST_VisuDetector",
  FB_VisuSensor: "ST_VisuDetector",
  FB_VisuStation: "ST_VisuStation",
};

/** The controller tags of the library: GVL_Visu's members, named without the GVL Logix does not have. */
const TAGS: Record<string, { type: string; doc: string }> = {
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
  evaluate(expression: string): number;
  version: string;
  protocol: number;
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
  for (const dt of findAll(doc, "dataType")) {
    const base = dt.baseType as Node;
    if (base.struct) structs.set(dt["@name"] as string, ((base.struct as Node).variable as Node[]).map(variable));
    else if (base.enum) enums.set(dt["@name"] as string, Object.keys((base.enum as Node).baseType as Node)[0]!);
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
  return {
    structs,
    enums,
    evaluate,
    version: constant("VISU_GlobalConst.VISU_str_LIBRARY_VERSION").replace(/'/g, ""),
    protocol: Number(constant("VISU_GlobalConst.VISU_un_PROTOCOL_VERSION")),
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

const ATOMIC_RADIX: Record<string, string> = { LREAL: "Float", REAL: "Float" };

function structDataType(name: string, members: Variable[], toLogix: (t: PlcType) => LogixType): string {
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
  return `<DataType Name="${name}" Family="NoFamily" Class="User">\n<Members>\n${lines.join("\n")}\n</Members>\n</DataType>`;
}

function member(open: string, doc: string | undefined): string {
  return doc ? `${open}>\n${description(doc)}</Member>` : `${open}/>`;
}

const description = (text: string) => `<Description>\n${cdata(text)}\n</Description>\n`;

const cdata = (text: string) => `<![CDATA[${text.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
