// @effect-diagnostics nodeBuiltinImport:off globalDate:off - Called from the Playwright allocation callback.
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";

type Resource = "browser-tab" | "screen-capture";
type Admission = { readonly validUntil: number } | { readonly reason: string };

export function fleetResourceExpired(validUntil: number): boolean {
  return validUntil <= Date.now();
}

export async function fleetResourceAdmission(
  command: string | undefined,
  resource: Resource,
): Promise<Admission> {
  if (command === undefined) return { validUntil: Infinity };
  const unavailable = { reason: "Fleet resource admission is unavailable." };
  if (!NodePath.isAbsolute(command)) return unavailable;
  return new Promise((resolve) => {
    NodeChildProcess.execFile(
      command,
      ["resources", "check", resource],
      {
        encoding: "utf8",
        timeout: 3_000,
        maxBuffer: 16_384,
      },
      (error, stdout) => {
        try {
          const receipt = JSON.parse(stdout);
          if (receipt.resource !== resource) return resolve(unavailable);
          if (
            !error &&
            receipt.ok === true &&
            Number.isFinite(receipt.validUntil) &&
            !fleetResourceExpired(receipt.validUntil)
          ) {
            return resolve({ validUntil: receipt.validUntil });
          }
          if (receipt.ok === false && typeof receipt.reason === "string") {
            return resolve({ reason: receipt.reason.slice(0, 300) });
          }
        } catch {
          // An unavailable or invalid receipt holds a new allocation.
        }
        return resolve(unavailable);
      },
    );
  });
}
