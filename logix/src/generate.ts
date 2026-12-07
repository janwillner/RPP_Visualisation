import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { generateL5x, libraryVersion } from "./l5x";

/** Where the generator reads the PLCopen export and writes the L5X, next to the TwinCAT library of the same version. */
export const EXPORT_FILE = fileURLToPath(new URL("../export/Syn_Visu.xml", import.meta.url));
export const l5xFile = (version: string) => fileURLToPath(new URL(`../../plc/library/Syn_Visu_${version}.L5X`, import.meta.url));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const xml = readFileSync(EXPORT_FILE, "utf8");
  const file = l5xFile(libraryVersion(xml));
  writeFileSync(file, generateL5x(xml));
  console.log(`wrote ${file}`);
}
