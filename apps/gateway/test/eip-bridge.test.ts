import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdsBridgeSymbolAccess } from "../src/ads-bridge-symbol-access";
import { SymbolNotFoundError } from "../src/symbol-access";

/**
 * The bridge's EtherNet/IP driver against libplctag's ControlLogix simulator `ab_server` (ADR 0025), through the
 * gateway's symbol access. Runs only where `AB_SERVER` names ab_server.exe (libplctag 2.7.3 or newer, for UDTs) and
 * the bridge is built (`pnpm build:bridge`). The simulator knows no member paths (`Tag.member`), so counted arrays,
 * read member by member, are covered by the bridge's own tests (`apps/ads-bridge-tests`).
 */
const abServer = process.env.AB_SERVER;
const bridgePath = fileURLToPath(new URL("../../ads-bridge/bin/Release/net9.0/AdsBridge.dll", import.meta.url));
const runs = abServer !== undefined && existsSync(abServer) && existsSync(bridgePath);
const port = 44_900 + Math.floor(Math.random() * 90);

let server: ChildProcess | undefined;
let plc: AdsBridgeSymbolAccess | undefined;

beforeAll(() => {
  if (!runs) return;
  server = spawn(abServer!, [
    "--plc=ControlLogix", "--path=1,0", `--port=${port}`,
    "--udt=ST_VisuManifest:nProtocolVersion:INT,nConfigVersion:DINT,fScale:LREAL",
    "--tag=GVL_Visu_stManifest:ST_VisuManifest[1]", "--tag=Positions:LREAL[2000]",
  ], { stdio: "ignore", windowsHide: true });
  plc = new AdsBridgeSymbolAccess({ bridgePath, eip: { gateway: `127.0.0.1:${port}`, path: "1,0", plc: "ControlLogix" } });
});

afterAll(() => {
  plc?.close();
  server?.kill();
});

describe.skipIf(!runs)("EtherNet/IP bridge against ab_server", () => {
  it("names a tag's type from the controller's listing and template, and no type for a missing tag", { timeout: 30_000 }, async () => {
    expect(await plc!.typeOf("GVL_Visu_stManifest")).toBe("ST_VisuManifest");
    expect(await plc!.typeOf("Positions")).toBe("ARRAY [0..1999] OF LREAL");
    expect(await plc!.typeOf("GVL_Visu.stManifest")).toBeUndefined();
  });

  it("reads a structure by its template and a large array in fragments", { timeout: 30_000 }, async () => {
    expect(await plc!.read("GVL_Visu_stManifest")).toEqual({ nProtocolVersion: 0, nConfigVersion: 0, fScale: 0 });
    expect(await plc!.read("Positions")).toHaveLength(2000);
    await expect(plc!.read("Missing")).rejects.toBeInstanceOf(SymbolNotFoundError);
  });

  it("refuses to write", { timeout: 30_000 }, async () => {
    await expect(plc!.sumWrite([{ path: "GVL_Visu_stManifest.nConfigVersion", value: 1 }])).rejects.toThrow(/read-only/);
  });
});
