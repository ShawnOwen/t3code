import { ProjectId, ThreadAgentId, type ThreadAgentMain } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { resolveThreadAgentDialogProfile } from "./ThreadAgentDialog.logic";

const profile: ThreadAgentMain = {
  kind: "main",
  id: ThreadAgentId.make("release-desk"),
  name: "Release Desk",
  type: "merger",
  purpose: "Ships releases",
  instructions: "Never skip the changelog.",
  accepts: "Release requests",
  returns: "A version and its notes",
  projectIds: [ProjectId.make("agents")],
  routes: [],
};

describe("resolveThreadAgentDialogProfile", () => {
  it("keeps a new agent on the form", () => {
    expect(
      resolveThreadAgentDialogProfile({
        profileRequested: false,
        detailLoaded: false,
        agent: null,
      }),
    ).toEqual({ status: "ready", profile: null });
  });

  it("stays on loading only while the detail is absent", () => {
    expect(
      resolveThreadAgentDialogProfile({
        profileRequested: true,
        detailLoaded: false,
        agent: null,
      }),
    ).toEqual({ status: "loading" });
  });

  it("reports a loaded thread that is not an agent's main", () => {
    expect(
      resolveThreadAgentDialogProfile({
        profileRequested: true,
        detailLoaded: true,
        agent: null,
      }),
    ).toEqual({ status: "missing" });
    expect(
      resolveThreadAgentDialogProfile({
        profileRequested: true,
        detailLoaded: true,
        agent: { kind: "child", id: profile.id },
      }),
    ).toEqual({ status: "missing" });
  });

  it("returns the loaded main profile", () => {
    expect(
      resolveThreadAgentDialogProfile({
        profileRequested: true,
        detailLoaded: true,
        agent: profile,
      }),
    ).toEqual({ status: "ready", profile });
  });
});
