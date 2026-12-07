import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AoiSource } from "./aoi";
import { generateL5x, libraryVersion } from "./l5x";

/** Where the generator reads the PLCopen export and writes the L5X, next to the TwinCAT library of the same version. */
export const EXPORT_FILE = fileURLToPath(new URL("../export/Syn_Visu.xml", import.meta.url));
export const l5xFile = (version: string) => fileURLToPath(new URL(`../../plc/library/Syn_Visu_${version}.L5X`, import.meta.url));

/** The Logix ST of the library's methods, one file per method (`logix/aoi/`). */
export const AOI_DIR = fileURLToPath(new URL("../aoi", import.meta.url));

export function readAoiSources(): AoiSource[] {
  return readdirSync(AOI_DIR)
    .filter((file) => file.endsWith(".st"))
    .sort()
    .map((file) => ({ file, text: readFileSync(join(AOI_DIR, file), "utf8") }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const xml = readFileSync(EXPORT_FILE, "utf8");
  const file = l5xFile(libraryVersion(xml));
  writeFileSync(file, generateL5x(xml, readAoiSources()));
  console.log(`wrote ${file}`);
}
