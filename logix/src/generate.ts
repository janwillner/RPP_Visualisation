import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AoiSource } from "./aoi";
import { generateLibrary, libraryVersion } from "./l5x";

/**
 * Where the generator reads the PLCopen export and writes the library: a folder of one L5X per AOI, next to the
 * TwinCAT library of the same version.
 */
export const EXPORT_FILE = fileURLToPath(new URL("../export/Syn_Visu.xml", import.meta.url));
export const libraryDir = (version: string) => fileURLToPath(new URL(`../../plc/library/Syn_Visu_${version}_Logix`, import.meta.url));
export const l5xFileName = (aoi: string) => `${aoi}.L5X`;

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
  const dir = libraryDir(libraryVersion(xml));
  // Written anew: no file of an AOI that no longer exists stays behind.
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const files = generateLibrary(xml, readAoiSources());
  for (const { aoi, l5x } of files) writeFileSync(join(dir, l5xFileName(aoi)), l5x);
  console.log(`wrote ${files.length} files to ${dir}`);
}
