import { describe, expect, it } from "vite-plus/test";

import {
  defaultPortRegistryPath,
  endpointFromRegistry,
  loopbackEndpoint,
  resolveExternalCdpEndpoint,
} from "./ExternalCdp.ts";

const registry = {
  ports: [
    { key: "comet-cdp", port: 9222, bind: "127.0.0.1", host: "127.0.0.1" },
    { key: "comet-dashboard", port: 3847, bind: "127.0.0.1 + ::1" },
    { key: "comet-cdp-human", port: 9226, bind: "127.0.0.1", status: "reserved-never-listen" },
    { key: "lan-only", port: 3456, bind: "0.0.0.0", host: "0.0.0.0" },
    { key: "no-port", bind: "127.0.0.1" },
  ],
};

describe("endpointFromRegistry", () => {
  it("resolves a registry key to its loopback CDP endpoint", () => {
    expect(endpointFromRegistry(registry, "comet-cdp")).toBe("http://127.0.0.1:9222");
    expect(endpointFromRegistry(registry, "comet-dashboard")).toBe("http://127.0.0.1:3847");
  });

  it("accepts a registry keyed by name", () => {
    expect(endpointFromRegistry({ ports: { comet: { port: 9300 } } }, "comet")).toBe(
      "http://127.0.0.1:9300",
    );
  });

  it.each([
    ["missing", /no "missing" entry/],
    ["comet-cdp-human", /reserves/],
    ["lan-only", /not bound to loopback/],
    ["no-port", /no valid port/],
  ])("refuses %s", (key, message) => {
    expect(() => endpointFromRegistry(registry, key)).toThrow(message);
  });
});

describe("loopbackEndpoint", () => {
  it.each([
    "http://127.0.0.1:9222",
    "ws://localhost:9222/devtools/browser/abc",
    "http://[::1]:9222",
  ])("accepts %s", (value) => expect(loopbackEndpoint(value)).toBe(value));

  it.each(["http://10.0.0.5:9222", "http://example.com:9222", "file:///tmp/x", "nonsense"])(
    "refuses %s",
    (value) => expect(() => loopbackEndpoint(value)).toThrow(),
  );
});

describe("resolveExternalCdpEndpoint", () => {
  const read = (files: Record<string, string>) => async (path: string) => {
    const file = files[path];
    if (file === undefined) throw new Error(`ENOENT ${path}`);
    return file;
  };

  it("is off unless enabled", async () => {
    expect(
      await resolveExternalCdpEndpoint(
        { enabled: false, endpoint: "registry:comet-cdp" },
        { readFile: read({}) },
      ),
    ).toBeUndefined();
  });

  it("reads the default registry under the home directory", async () => {
    const path = defaultPortRegistryPath("/home/t3");
    expect(path).toBe("/home/t3/.config/equa/ports/registry.json");
    expect(
      await resolveExternalCdpEndpoint(
        { enabled: true, endpoint: "registry:comet-cdp" },
        { home: "/home/t3", env: {}, readFile: read({ [path]: JSON.stringify(registry) }) },
      ),
    ).toBe("http://127.0.0.1:9222");
  });

  it("honours T3_PORT_REGISTRY", async () => {
    expect(
      await resolveExternalCdpEndpoint(
        { enabled: true, endpoint: "registry:comet-cdp" },
        {
          env: { T3_PORT_REGISTRY: "/etc/ports.json" },
          readFile: read({ "/etc/ports.json": JSON.stringify(registry) }),
        },
      ),
    ).toBe("http://127.0.0.1:9222");
  });

  it("explains an unreadable registry", async () => {
    await expect(
      resolveExternalCdpEndpoint(
        { enabled: true, endpoint: "registry:comet-cdp" },
        { home: "/nowhere", env: {}, readFile: read({}) },
      ),
    ).rejects.toThrow(/Could not read the port registry/);
  });

  it("takes a direct loopback URL", async () => {
    expect(
      await resolveExternalCdpEndpoint({ enabled: true, endpoint: "http://127.0.0.1:9333" }),
    ).toBe("http://127.0.0.1:9333");
  });
});
