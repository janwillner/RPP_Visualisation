/**
 * The Add-On Instructions of the Logix library (ADR 0026), from the hand-written Logix ST in `logix/aoi/`. A source
 * file is one method; its header says for which component types it is made and declares its parameters and local
 * tags:
 *
 *     (*@
 *     types: Delta Cartesian
 *     description: Sets zone Zone (1-based) ...
 *     inout Manifest: ST_VisuManifest -- GVL_Visu_stManifest
 *     input Zone: UINT -- [-] 1-based
 *     output Result: BOOL -- TRUE if set
 *     local i: DINT
 *     @*)
 *
 * It becomes `Visu<Type>_<file name>` per type (the name up to its first dot: `Configure.Delta.st`), whose first
 * parameter is the component (`Component : FB_Visu<Type>`) except for `Machine`, which declares its own; a file with
 * `name:` instead of `types:` is one AOI of that name.
 *
 * Placeholders: `{{Type}}`, `{{ComponentType}}` (its E_VisuComponentType value), `{{E_Enum.VALUE}}`, `{{CONSTANT}}`
 * (a GVL constant), `{{VERSION_MAJOR}}` / `MINOR` / `PATCH`; statements: `{{SET_STRING target 'text'}}` or
 * `{{SET_STRING target CONSTANT}}` (a string's characters and length), `{{TIMESTAMP target}}` on a line of its own
 * (the current time in ns since 2000 into a ULINT; it declares its locals `Now` and `Epoch`) and the expression
 * `{{INDEX_SLOT id}}` (the product index's first slot for an id). Lines between `//@if Type ...` and `//@end` are
 * kept only for those types. A local tag whose type is an AOI calls it: a dependency.
 */

/** One source file of `logix/aoi/`. */
export interface AoiSource {
  file: string;
  text: string;
}

/** What the generator needs to fill in the placeholders. */
export interface AoiContext {
  /** An enumeration's value by `E_Enum.VALUE`, or undefined. */
  enumValue(name: string): number | undefined;
  /** A GVL constant's initial value as written in TwinCAT, or undefined. */
  constant(name: string): string | undefined;
  version: string;
}

type Usage = "Input" | "Output" | "InOut";

interface Declaration {
  name: string;
  dataType: string;
  /** Array size of a local tag; 0 = no array. */
  dimension: number;
  description: string | undefined;
}

interface Parameter extends Declaration {
  usage: Usage;
}

/** One AOI as the L5X needs it. */
export interface AoiDefinition {
  name: string;
  description: string;
  parameters: Parameter[];
  locals: Declaration[];
  /** The ST logic, line by line. */
  lines: string[];
  /** AOIs it calls. */
  dependencies: string[];
}

/** The component types with a container `FB_Visu<Type>`; Machine takes the machine entry instead. */
const CONTAINER_TYPES = new Set(["Conveyor", "Delta", "Cartesian", "Vision", "Sensor", "Station"]);

/** Every AOI of the sources, in an order where an AOI comes after those it calls. */
export function aoiDefinitions(sources: AoiSource[], context: AoiContext): AoiDefinition[] {
  const all = sources.flatMap((source) => expand(source, context));
  const byName = new Map(all.map((a) => [a.name, a]));
  const ordered: AoiDefinition[] = [];
  const visit = (a: AoiDefinition, path: string[]) => {
    if (ordered.includes(a)) return;
    if (path.includes(a.name)) throw new Error(`AOIs call each other in a circle: ${[...path, a.name].join(" -> ")}`);
    for (const d of a.dependencies) {
      const dependency = byName.get(d);
      if (!dependency) throw new Error(`${a.name} calls ${d}, which no source defines`);
      visit(dependency, [...path, a.name]);
    }
    ordered.push(a);
  };
  [...all].sort((a, b) => a.name.localeCompare(b.name)).forEach((a) => visit(a, []));
  return ordered;
}

function expand(source: AoiSource, context: AoiContext): AoiDefinition[] {
  const text = source.text.replace(/\r\n/g, "\n");
  const header = /^\(\*@\n([\s\S]*?)\n@\*\)\n/.exec(text);
  if (!header) throw new Error(`${source.file}: no (*@ ... @*) header`);
  // Configure.Conveyor.st: the method of a file is its name up to the first dot.
  const base = source.file.replace(/\.st$/, "").split(".")[0]!;
  const fields = new Map<string, string>();
  const declarations: { kind: string; line: string }[] = [];
  for (const line of header[1]!.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const declaration = /^(input|output|inout|local)\s+(.*)$/.exec(line);
    if (declaration) declarations.push({ kind: declaration[1]!, line: declaration[2]! });
    else {
      const field = /^(\w+):\s*(.*)$/.exec(line);
      if (!field) throw new Error(`${source.file}: cannot read header line "${line}"`);
      fields.set(field[1]!, field[2]!);
    }
  }
  const body = text.slice(header[0].length);
  const description = fields.get("description") ?? "";
  if (fields.has("name")) return [definition(fields.get("name")!, undefined, description, declarations, body, context, source.file)];
  const types = (fields.get("types") ?? "").split(/\s+/).filter(Boolean);
  if (types.length === 0) throw new Error(`${source.file}: give "types:" or "name:"`);
  return types.map((type) => definition(`Visu${type}_${base}`, type, description, declarations, body, context, source.file));
}

function definition(
  name: string,
  type: string | undefined,
  description: string,
  declarations: { kind: string; line: string }[],
  body: string,
  context: AoiContext,
  file: string,
): AoiDefinition {
  const fill = (s: string) => placeholders(s, type, context, `${file} (${name})`);
  const parameters: Parameter[] = [];
  if (type !== undefined && CONTAINER_TYPES.has(type)) {
    parameters.push({ usage: "InOut", name: "Component", dataType: `FB_Visu${type}`, dimension: 0, description: "the component" });
  }
  const locals: Declaration[] = [];
  for (const { kind, line } of declarations) {
    const d = /^(\w+)\s*:\s*([\w{}]+)(?:\[(\d+)\])?\s*(?:--\s*(.*))?$/.exec(fill(line));
    if (!d) throw new Error(`${file}: cannot read declaration "${line}"`);
    const declaration = { name: d[1]!, dataType: d[2]!, dimension: Number(d[3] ?? 0), description: d[4] };
    if (kind === "local") locals.push(declaration);
    else parameters.push({ ...declaration, usage: kind === "input" ? "Input" : kind === "output" ? "Output" : "InOut" });
  }
  if (/\{\{TIMESTAMP\s/.test(body) && !locals.some((l) => l.name === "Now")) {
    locals.push({ name: "Now", dataType: "LINT", dimension: 0, description: "[us] since 1970-01-01" });
    locals.push({ name: "Epoch", dataType: "LINT", dimension: 0, description: "[us] from 1970-01-01 to 2000-01-01" });
  }
  return {
    name,
    description: fill(description),
    parameters,
    locals,
    lines: fill(onlyFor(body, type, file)).replace(/\s+$/, "").split("\n"),
    dependencies: [...new Set(locals.map((l) => l.dataType).filter((t) => /^Visu\w*_\w+$/.test(t)))],
  };
}

/** Keeps the lines between `//@if A B` and `//@end` only for the types listed. */
function onlyFor(body: string, type: string | undefined, file: string): string {
  const out: string[] = [];
  let keep: boolean | undefined;
  for (const line of body.split("\n")) {
    const start = /^\s*\/\/@if\s+(.*)$/.exec(line);
    if (start) {
      if (keep !== undefined) throw new Error(`${file}: //@if inside //@if`);
      keep = type !== undefined && start[1]!.split(/\s+/).includes(type);
      continue;
    }
    if (/^\s*\/\/@end\s*$/.test(line)) {
      if (keep === undefined) throw new Error(`${file}: //@end without //@if`);
      keep = undefined;
      continue;
    }
    if (keep !== false) out.push(line);
  }
  if (keep !== undefined) throw new Error(`${file}: //@if without //@end`);
  return out.join("\n");
}

function placeholders(text: string, type: string | undefined, context: AoiContext, where: string): string {
  const [major, minor, patch] = context.version.split(".");
  // The contract's timestamps count ns since 2000 (TwinCAT's DC time); WallClockTime gives us since 1970, and
  // 946684800 s lie between the two. In steps, as Logix ST takes no literal that large.
  const stamped = text.replace(/^([ \t]*)\{\{TIMESTAMP\s+(\S+)\}\}[ \t]*$/gm, (_, indent: string, target: string) =>
    ["GSV(WallClockTime, , CurrentValue, Now);", "Epoch := 946684800;", "Epoch := Epoch * 1000000;", `${target} := (Now - Epoch) * 1000;`]
      .map((line) => indent + line)
      .join("\n"),
  );
  return stamped.replace(/\{\{([^}]+)\}\}/g, (_, raw: string) => {
    const name = raw.trim();
    const setString = /^SET_STRING\s+(\S+)\s+(.+)$/.exec(name);
    if (setString) return setStringStatements(setString[1]!, setString[2]!.trim(), context, where);
    const slot = /^INDEX_SLOT\s+(.+)$/.exec(name);
    if (slot) return indexSlot(slot[1]!.trim(), Number(value("VISU_un_PRODUCT_INDEX_SIZE")), where);
    if (name === "Type" && type !== undefined) return type;
    if (name === "ComponentType" && type !== undefined) return value(`E_VisuComponentType.${type.toUpperCase()}`);
    if (name === "VERSION_MAJOR") return String(Number(major));
    if (name === "VERSION_MINOR") return String(Number(minor));
    if (name === "VERSION_PATCH") return String(Number(patch));
    return value(name);
  });

  function value(name: string): string {
    const enumValue = context.enumValue(name);
    if (enumValue !== undefined) return String(enumValue);
    const constant = context.constant(name);
    if (constant !== undefined) return constant;
    throw new Error(`${where}: unknown placeholder {{${name}}}`);
  }
}

/**
 * The product index's first slot for an id, as TwinCAT's `_FB_VisuConveyor.m_IndexSlotOf`: the low bits of
 * id * 2654435761 in 32 bits. Those are the low bits of the product of the factors' low bits, which stays within a DINT.
 */
function indexSlot(id: string, size: number, where: string): string {
  if (size <= 0 || (size & (size - 1)) !== 0) throw new Error(`${where}: the product index size ${size} is no power of two`);
  const factor = 2654435761 % size;
  if ((size - 1) * factor >= 2 ** 31) throw new Error(`${where}: the product index size ${size} is too large for a DINT hash`);
  return `(((${id}) AND ${size - 1}) * ${factor}) AND ${size - 1}`;
}

/** Statements that write `text` (a 'quoted' literal or a string constant) into a Logix string: characters and length. */
function setStringStatements(target: string, source: string, context: AoiContext, where: string): string {
  const literal = /^'(.*)'$/.exec(source)?.[1] ?? /^'(.*)'$/.exec(context.constant(source) ?? "")?.[1];
  if (literal === undefined) throw new Error(`${where}: SET_STRING needs a 'text' or a string constant, got ${source}`);
  const chars = [...literal].map((c, i) => `${target}.DATA[${i}] := ${c.charCodeAt(0)};`);
  return [...chars, `${target}.LEN := ${literal.length};`].join(" ");
}
