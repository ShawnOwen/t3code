import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { selectStartupThread } from "./startupThread";

const thread = (environment: string, openedAt: number) => ({
  environmentId: EnvironmentId.make(environment),
  id: ThreadId.make("shared"),
  opens: { openedAt },
  archivedAt: null,
  deletedAt: null,
});
const local = thread("local", 5);
const remote = thread("remote", 10);
it("prefers the device's selection even when another environment has newer activity", () => {
  expect(selectStartupThread([remote, local], "local:shared")).toBe(local);
});
it("uses opening history only before the first device selection", () => {
  expect(selectStartupThread([local, remote], "")).toBe(remote);
  expect(selectStartupThread([thread("unseen", 0)], "")).toBeNull();
  expect(selectStartupThread([remote], "local:shared")).toBeNull();
});
it("skips archived and deleted threads", () => {
  expect(selectStartupThread([{ ...local, archivedAt: "now" }], "local:shared")).toBeNull();
  expect(selectStartupThread([{ ...local, deletedAt: "now" }], "")).toBeNull();
});
