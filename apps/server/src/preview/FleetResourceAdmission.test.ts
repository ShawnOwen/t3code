import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { fleetResourceAdmission } from "./FleetResourceAdmission.ts";

type Callback = (error: Error | null, stdout: string) => void;
const exec = vi.hoisted(() =>
  vi.fn<(_cmd: string, _args: string[], _opts: object, cb: Callback) => void>(),
);
const now = 1_797_029_450_000;
vi.mock("node:child_process", () => ({ execFile: exec }));

describe("preview resource admission", () => {
  beforeEach(() => {
    exec.mockReset();
    vi.setSystemTime(now);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("leaves configurations without a gate on their current path", async () => {
    await expect(fleetResourceAdmission(undefined, "browser-tab")).resolves.toEqual({
      validUntil: Infinity,
    });
    expect(exec).not.toHaveBeenCalled();
  });

  it("passes a fresh receipt for the matching resource", async () => {
    const validUntil = now + 5_000;
    exec.mockImplementation((_command, _args, _options, cb: Callback) => {
      cb(null, JSON.stringify({ ok: true, resource: "browser-tab", validUntil }));
    });
    await expect(fleetResourceAdmission("/fixture/route", "browser-tab")).resolves.toEqual({
      validUntil,
    });
    expect(exec.mock.calls[0]?.[1]).toEqual(["resources", "check", "browser-tab"]);
  });

  it("holds a recording on a refusal and rejects a stale allow", async () => {
    exec.mockImplementationOnce((_command, _args, _options, cb: Callback) => {
      cb(
        new Error("exit 2"),
        JSON.stringify({
          ok: false,
          resource: "screen-capture",
          reason: "controller resource gate is closed",
        }),
      );
    });
    await expect(fleetResourceAdmission("/fixture/route", "screen-capture")).resolves.toEqual({
      reason: "controller resource gate is closed",
    });
    exec.mockImplementationOnce((_command, _args, _options, cb: Callback) => {
      cb(null, JSON.stringify({ ok: true, resource: "browser-tab", validUntil: now - 1 }));
    });
    await expect(fleetResourceAdmission("/fixture/route", "browser-tab")).resolves.toEqual({
      reason: "Fleet resource admission is unavailable.",
    });
  });
});
