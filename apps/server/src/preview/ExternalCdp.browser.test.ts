// @effect-diagnostics nodeBuiltinImport:off - Drives a real headless browser over CDP.
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import type * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { chromium } from "playwright-core";
import { describe, expect, it } from "vite-plus/test";

import { resolveExternalCdpEndpoint } from "./ExternalCdp.ts";
import { ServerBrowserContexts } from "./ServerBrowserContexts.ts";

const FIXTURE = `<!doctype html><title>external-cdp-fixture</title><h1 id="ok">attached</h1>`;

const freePort = async () => {
  const server = NodeHttp.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as NodeNet.AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
};

// The "external" browser is a throwaway headless one, never a signed-in or shared session.
describe("external CDP browser", () => {
  it("attaches through a port registry key, navigates and screenshots", async () => {
    const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-external-cdp-"));
    const fixture = NodeHttp.createServer((_request, response) =>
      response.writeHead(200, { "content-type": "text/html" }).end(FIXTURE),
    );
    await new Promise<void>((resolve) => fixture.listen(0, "127.0.0.1", resolve));
    const fixturePort = (fixture.address() as NodeNet.AddressInfo).port;
    const cdpPort = await freePort();
    const external = await chromium.launchPersistentContext(NodePath.join(directory, "profile"), {
      headless: true,
      args: [
        `--remote-debugging-port=${cdpPort}`,
        // Nothing outside this machine's loopback resolves.
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      ],
    });
    const registry = NodePath.join(directory, "registry.json");
    NodeFS.writeFileSync(
      registry,
      JSON.stringify({ ports: [{ key: "test-cdp", port: cdpPort, bind: "127.0.0.1" }] }),
    );
    // A separate observer reads targets raw; Playwright files foreign contexts under its default one.
    const observer = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
    const cdp = await observer.newBrowserCDPSession();
    const defaultContextPages = async () => {
      const { browserContextIds } = (await cdp.send("Target.getBrowserContexts")) as {
        browserContextIds: string[];
      };
      const { targetInfos } = await cdp.send("Target.getTargets");
      return targetInfos
        .filter((target) => target.type === "page")
        .filter((target) => !browserContextIds.includes(target.browserContextId ?? ""))
        .map((target) => target.url);
    };
    const userPages = await defaultContextPages();
    const unavailable: Array<unknown> = [];
    const pool = new ServerBrowserContexts({
      profilesDir: NodePath.join(directory, "t3-profiles"),
      executable: async () => {
        throw new Error("The built-in browser must not launch while the external one answers.");
      },
      chrome: { version: "158.0.0.0", platform: "darwin" },
      externalCdp: () =>
        resolveExternalCdpEndpoint(
          { enabled: true, endpoint: "registry:test-cdp" },
          { env: { T3_PORT_REGISTRY: registry } },
        ),
      onExternalUnavailable: (_endpoint, cause) => unavailable.push(cause),
    });
    try {
      expect(await pool.usesExternalBrowser()).toBe(true);
      const context = await pool.contextFor("default");
      const page = await context.newPage();
      const url = `http://127.0.0.1:${fixturePort}/`;
      await page.goto(url);
      expect(await page.title()).toBe("external-cdp-fixture");
      expect(await page.textContent("#ok")).toBe("attached");
      const screenshot = await page.screenshot();
      expect(screenshot.subarray(0, 8)).toEqual(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
      expect(unavailable).toEqual([]);
      // T3's tab lived in its own context; the attached browser's own pages were untouched.
      expect(await defaultContextPages()).toEqual(userPages);
      await pool.close();
      expect(await defaultContextPages()).toEqual(userPages);
      const { targetInfos } = await cdp.send("Target.getTargets");
      expect(targetInfos.some((target) => target.url === url)).toBe(false);
      const evidence = process.env.T3_EXTERNAL_CDP_EVIDENCE;
      if (evidence) {
        NodeFS.writeFileSync(
          evidence,
          JSON.stringify(
            {
              test: "external CDP browser attaches through a port registry key, navigates and screenshots",
              endpoint: "registry:test-cdp -> 127.0.0.1 (throwaway headless profile)",
              url,
              title: "external-cdp-fixture",
              screenshotBytes: screenshot.byteLength,
              builtInBrowserLaunched: false,
              attachedBrowserPagesTouched: false,
              result: "pass",
            },
            null,
            2,
          ),
        );
      }
    } finally {
      await pool.close();
      await observer.close();
      await external.close();
      await new Promise((resolve) => fixture.close(resolve));
      NodeFS.rmSync(directory, { recursive: true, force: true });
    }
  });
});
