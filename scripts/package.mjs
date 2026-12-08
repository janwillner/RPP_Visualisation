// Builds the self-contained Windows package for Beckhoff IPCs (ADR 0004):
//   dist/rpp-visualisation-<version>-win-x64.zip
// containing node.exe, the bundled gateway, the web app, the self-contained ADS bridge, the WinSW service
// wrapper, the install scripts and the compiled PLC libraries (plc/Syn_Visu_<version>.compiled-library and
// plc/Syn_Config_<version>.compiled-library, the newest of each in plc/library, without source code) with the Logix
// library of that Syn_Visu version (plc/Syn_Visu_<version>_Logix/). Needs Windows, Node and the .NET SDK; downloads
// are cached in .cache/.
//
// Version: see app-version.mjs (1.2.3 from a CI tag, else e.g. 0.1.0+aa29151). It goes into the gateway bundle, the
// web app, the VERSION file and the zip name.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { appVersion } from "./app-version.mjs";

// Pinned third-party binaries with their SHA-256. When bumping Node, take the win-x64/node.exe line from
// https://nodejs.org/dist/<version>/SHASUMS256.txt. WinSW: v2.12.0, self-contained x64 build.
const NODE_VERSION = "v24.22.2";
const NODE_SHA256 = "1c331340fa6cac5e4294725959070a143fa0507195a78ad77eed7943f719aac9";
const WINSW_URL = "https://github.com/winsw/winsw/releases/download/v2.12.0/WinSW-x64.exe";
const WINSW_SHA256 = "05b82d46ad331cc16bdc00de5c6332c1ef818df8ceefcd49c726553209b3a0da";
// Node's own LICENSE of that version (node.exe and the libraries in it), for the third-party notices.
const NODE_LICENSE_SHA256 = "5888dbb9a1d2b18f2c3e6c5f6af1b39de658372b402a0577b002777f14c62ace";
// The npm projects whose production dependencies end up in gateway.mjs and web/.
const BUNDLED_PROJECTS = ["@rpp/gateway", "@rpp/visualisation", "@rpp/configurator", "@rpp/simulator"];

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// The guide the gateway shows at /docs and the folder of its diagrams; keep in step with apps/gateway/src/docs-texts.ts.
const GUIDE_FILE = "plc-library-guide.md";
const IMAGES_DIR = "images";
const cache = join(root, ".cache", "package");
const version = resolveVersion();
// "+" separates the commit in the version; file names and download links keep a plain "-".
const fileVersion = version.replace("+", "-");
const name = `rpp-visualisation-${fileVersion}-win-x64`;
const out = join(root, "dist", name);
const zip = join(root, "dist", `${name}.zip`);

if (process.platform !== "win32") fail("The Windows package must be built on Windows.");

step(`Packaging ${name}`);
rmSync(out, { recursive: true, force: true });
rmSync(zip, { force: true });
mkdirSync(out, { recursive: true });
mkdirSync(cache, { recursive: true });

step("Bundling the gateway");
await build({
  entryPoints: [join(root, "apps/gateway/src/main.ts")],
  outfile: join(out, "gateway.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  // Optional native speed-ups of ws; it falls back to plain JS when they are missing.
  external: ["bufferutil", "utf-8-validate"],
  // CommonJS dependencies call require() for Node built-ins, which an ESM bundle does not provide by itself.
  banner: { js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
  define: {
    // The release version reported at /health and in the log (apps/gateway/src/version.ts).
    __RPP_VERSION__: JSON.stringify(version),
    // The PLC library guide at /docs and its diagrams (apps/gateway/src/docs-texts.ts), so the package needs no docs
    // folder.
    __RPP_DOCS__: JSON.stringify({
      guide: readFileSync(join(root, "docs", GUIDE_FILE), "utf8"),
      images: Object.fromEntries(
        readdirSync(join(root, "docs", IMAGES_DIR)).map((file) => [file, readFileSync(join(root, "docs", IMAGES_DIR, file), "utf8")]),
      ),
    }),
  },
  logLevel: "warning",
});

// Every web app shows the same version as the gateway, even when the tree changes while packaging. The configurator and
// the Simulator go into web/configurator/ and web/simulator/, where the gateway finds them (ADR 0019, 0020).
for (const [app, target] of [
  ["visualisation", "web"],
  ["configurator", "web/configurator"],
  ["simulator", "web/simulator"],
]) {
  step(`Building the ${app}`);
  run(process.execPath, [join(root, `apps/${app}/node_modules/vite/bin/vite.js`), "build"], join(root, `apps/${app}`), {
    RPP_VERSION: version,
  });
  cpSync(join(root, `apps/${app}/dist`), join(out, target), { recursive: true });
}

step("Publishing the ADS bridge (self-contained, single file)");
const bridgeOut = join(cache, "bridge");
rmSync(bridgeOut, { recursive: true, force: true });
run("dotnet", [
  "publish", join(root, "apps/ads-bridge"),
  "-c", "Release", "-r", "win-x64", "--self-contained", "true",
  "-p:PublishSingleFile=true", "-p:IncludeNativeLibrariesForSelfExtract=true", "-p:DebugType=none",
  "-o", bridgeOut,
]);
cpSync(join(bridgeOut, "AdsBridge.exe"), join(out, "AdsBridge.exe"));
// libplctag for EtherNet/IP sources (ADR 0025): written next to the exe once here, so the service never extracts it.
run(join(bridgeOut, "AdsBridge.exe"), ["--extract-native"]);
cpSync(join(bridgeOut, "plctag.dll"), join(out, "plctag.dll"));

step(`Adding Node ${NODE_VERSION}`);
cpSync(await download(`https://nodejs.org/dist/${NODE_VERSION}/win-x64/node.exe`, `node-${NODE_VERSION}.exe`, NODE_SHA256), join(out, "node.exe"));

step("Adding the WinSW service wrapper");
cpSync(await download(WINSW_URL, "WinSW-v2.12.0-x64.exe", WINSW_SHA256), join(out, "winsw.exe"));

step("Adding install scripts and docs");
for (const file of ["install.ps1", "uninstall.ps1"]) cpSync(join(root, "deploy/windows", file), join(out, file));
cpSync(join(root, "docs/deployment.md"), join(out, "DEPLOYMENT.md"));
cpSync(join(root, "LICENSE"), join(out, "LICENSE"));
const nodeLicense = await download(
  `https://raw.githubusercontent.com/nodejs/node/${NODE_VERSION}/LICENSE`, `node-${NODE_VERSION}-LICENSE`, NODE_LICENSE_SHA256);
writeFileSync(join(out, "THIRD-PARTY-NOTICES.txt"), [
  readFileSync(join(root, "THIRD-PARTY-NOTICES.txt"), "utf8"),
  `\n\nNode.js ${NODE_VERSION} (node.exe)\n  https://github.com/nodejs/node/blob/${NODE_VERSION}/LICENSE\n\n`,
  readFileSync(nodeLicense, "utf8"),
  bundledNpmNotices(),
].join(""));
writeFileSync(join(out, "VERSION"), `${version}\n`);

mkdirSync(join(out, "plc"));
// Syn_Visu for the visualisation, Syn_Config for the configurator's parameter sets and the Simulator's recipe (ADR 0017,
// 0022).
for (const name of ["Syn_Visu", "Syn_Config"]) {
  const library = newestCompiledLibrary(name);
  step(`Adding the PLC library ${library}`);
  cpSync(join(root, "plc/library", library), join(out, "plc", library));
}
// The Logix library of the same Syn_Visu version (ADR 0026): one AOI export per AOI.
const logix = newestCompiledLibrary("Syn_Visu").replace(/\.compiled-library$/, "_Logix");
if (!existsSync(join(root, "plc/library", logix))) fail(`No plc/library/${logix}: run "pnpm --filter @rpp/logix generate".`);
step(`Adding the Logix library ${logix}`);
cpSync(join(root, "plc/library", logix), join(out, "plc", logix), { recursive: true });

step("Zipping");
run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `Compress-Archive -Path '${out}\\*' -DestinationPath '${zip}'`]);
console.log(`\nDone: ${zip}`);

function resolveVersion() {
  try {
    return appVersion(root);
  } catch (error) {
    fail(error.message);
  }
}

/** Downloads into the cache once and verifies the SHA-256 (also for cached files). */
async function download(url, fileName, sha256) {
  const target = join(cache, fileName);
  if (!existsSync(target)) {
    const response = await fetch(url);
    if (!response.ok) fail(`Download failed (${response.status}): ${url}`);
    writeFileSync(target, Buffer.from(await response.arrayBuffer()));
  }
  const actual = createHash("sha256").update(readFileSync(target)).digest("hex");
  if (actual !== sha256) {
    rmSync(target);
    fail(`Checksum mismatch for ${url}: expected ${sha256}, got ${actual}`);
  }
  return target;
}

/**
 * The compiled library `name` (Syn_Visu, Syn_Config) of the highest version in plc/library (exported from XAE with
 * "Save as compiled library", so it holds no source code). It must exist: a package never ships without the
 * libraries its PLC programs need.
 */
function newestCompiledLibrary(name) {
  const pattern = new RegExp(`^${name}_(\\d+)\\.(\\d+)\\.(\\d+)\\.compiled-library$`);
  const found = readdirSync(join(root, "plc/library"))
    .map((file) => ({ file, match: pattern.exec(file) }))
    .filter((f) => f.match)
    .map((f) => ({ file: f.file, parts: f.match.slice(1).map(Number) }))
    .sort((a, b) => b.parts[0] - a.parts[0] || b.parts[1] - a.parts[1] || b.parts[2] - a.parts[2]);
  if (!found.length) fail(`No plc/library/${name}_<version>.compiled-library: export it from XAE first.`);
  return found[0].file;
}

/** The npm packages bundled into the gateway and the web apps (their production dependencies), with license texts. */
function bundledNpmNotices() {
  // npm_execpath is pnpm itself when the script runs as "pnpm package".
  if (!process.env.npm_execpath) fail("Run this as \"pnpm package\": the notices come from \"pnpm licenses list\".");
  const pnpm = process.env.npm_execpath;
  const args = ["licenses", "list", "--prod", "--json", ...BUNDLED_PROJECTS.flatMap((p) => ["--filter", p])];
  // pnpm is a native executable or a script run by node, depending on how it was installed.
  const json = pnpm.toLowerCase().endsWith(".exe")
    ? execFileSync(pnpm, args, { cwd: root, encoding: "utf8" })
    : execFileSync(process.execPath, [pnpm, ...args], { cwd: root, encoding: "utf8" });
  const packages = Object.values(JSON.parse(json))
    .flat()
    .filter((pkg) => !pkg.name.startsWith("@rpp/"))
    .sort((a, b) => a.name.localeCompare(b.name));
  const sections = packages.map((pkg) => {
    const dir = pkg.paths[0];
    const texts = readdirSync(dir)
      .filter((file) => /^(licen[cs]e|notice|copying)/i.test(file))
      .map((file) => readFileSync(join(dir, file), "utf8").trim());
    const head = `${pkg.name} ${pkg.versions.join(", ")} (${pkg.license})${pkg.homepage ? `\n  ${pkg.homepage}` : ""}`;
    const body =
      texts.length > 0
        ? texts.join("\n\n")
        : `  Licensed under ${pkg.license}. The package has no license file; its copyright notice and license text are at` +
          ` its project page${pkg.homepage ? ` (${pkg.homepage})` : ""}.`;
    return `${head}\n\n${body}`;
  });
  return `\n\nnpm packages bundled into gateway.mjs and web/\n\n${sections.join(`\n\n${"-".repeat(80)}\n\n`)}\n`;
}

function run(command, args, cwd = root, env = {}) {
  execFileSync(command, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
}

function step(message) {
  console.log(`\n> ${message}`);
}

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}
