// @effect-diagnostics nodeBuiltinImport:off - Resolves the endpoint on the Playwright side, outside Effect.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { BrowserExternalCdpSettings } from "@t3tools/contracts";

/** Where `registry:<key>` endpoints are looked up unless `T3_PORT_REGISTRY` names another file. */
export const defaultPortRegistryPath = (home: string = NodeOS.homedir()) =>
  NodePath.join(home, ".config", "equa", "ports", "registry.json");

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

// Thrown into Playwright's promise code, which reports only the message.
const endpointError = (message: string) => new Error(`External CDP browser: ${message}`);

interface RegistryEntry {
  readonly key?: unknown;
  readonly port?: unknown;
  readonly host?: unknown;
  readonly bind?: unknown;
  readonly status?: unknown;
}

const loopbackHost = (entry: RegistryEntry) => {
  // `bind` may list several addresses ("127.0.0.1 + ::1"); any loopback one will do.
  const candidates = [entry.host, ...String(entry.bind ?? "").split(/[\s,+]+/)].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  return candidates.find((value) => LOOPBACK_HOSTS.has(value));
};

const formatHost = (host: string) => (host === "::1" ? "[::1]" : host);

/** Reads one port out of a registry document shaped `{ ports: [{ key, port, host|bind }] }`. */
export const endpointFromRegistry = (document: unknown, key: string): string => {
  const ports =
    typeof document === "object" && document !== null
      ? (document as { readonly ports?: unknown }).ports
      : undefined;
  const entries: ReadonlyArray<RegistryEntry> = Array.isArray(ports)
    ? ports
    : typeof ports === "object" && ports !== null
      ? Object.entries(ports).map(([name, value]) => ({ key: name, ...(value as object) }))
      : [];
  const entry = entries.find((candidate) => candidate?.key === key);
  if (!entry) throw endpointError(`The port registry has no "${key}" entry.`);
  if (entry.status === "reserved-never-listen") {
    throw endpointError(`The port registry reserves "${key}" so nothing listens.`);
  }
  const port = entry.port;
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65_535) {
    throw endpointError(`The port registry entry "${key}" has no valid port.`);
  }
  const host =
    loopbackHost(entry) ??
    (entry.host === undefined && entry.bind === undefined ? "127.0.0.1" : undefined);
  if (host === undefined) {
    throw endpointError(`The port registry entry "${key}" is not bound to loopback.`);
  }
  return `http://${formatHost(host)}:${port}`;
};

/** Accepts only loopback URLs: a remote CDP endpoint would hand agents someone else's browser. */
export const loopbackEndpoint = (value: string): string => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw endpointError(`"${value}" is not a URL.`);
  }
  if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) {
    throw endpointError(`"${value}" is not an http(s) or ws(s) URL.`);
  }
  if (!LOOPBACK_HOSTS.has(url.hostname)) {
    throw endpointError(`"${value}" is not a loopback address.`);
  }
  return value;
};

export interface ResolveOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly home?: string;
  readonly readFile?: (path: string) => Promise<string>;
}

/** Undefined when the setting is off; otherwise the CDP endpoint to attach to. */
export const resolveExternalCdpEndpoint = async (
  setting: BrowserExternalCdpSettings,
  options: ResolveOptions = {},
): Promise<string | undefined> => {
  if (!setting.enabled) return undefined;
  const endpoint = setting.endpoint.trim();
  const registryKey = /^registry:(.+)$/.exec(endpoint)?.[1];
  if (registryKey === undefined) return loopbackEndpoint(endpoint);
  const env = options.env ?? process.env;
  const file = env.T3_PORT_REGISTRY?.trim() || defaultPortRegistryPath(options.home);
  const read = options.readFile ?? ((path: string) => NodeFSP.readFile(path, "utf8"));
  let document: unknown;
  try {
    document = JSON.parse(await read(file));
  } catch (cause) {
    throw endpointError(`Could not read the port registry at ${file}: ${String(cause)}`);
  }
  return endpointFromRegistry(document, registryKey);
};
