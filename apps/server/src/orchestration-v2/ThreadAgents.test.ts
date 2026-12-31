import { assert, it } from "@effect/vitest";
import {
  CommandId,
  type OrchestrationV2AppThread,
  ProjectId,
  ProviderInstanceId,
  ThreadAgentId,
  type ThreadAgentMain,
  ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { planThreadAgentChange, type ThreadAgentMainThread } from "./ThreadAgents.ts";

const now = DateTime.makeUnsafe("2026-07-24T09:00:00.000Z");
const projectId = ProjectId.make("project:thread-agents");
const providerInstanceId = ProviderInstanceId.make("codex");
const agent = {
  kind: "main",
  id: ThreadAgentId.make("release-desk"),
  name: "Release Desk",
  type: "merger",
  purpose: "Ships releases",
  instructions: "Never skip the changelog.",
  accepts: "Release requests",
  returns: "A version and its notes",
  projectIds: [],
  routes: [],
} satisfies ThreadAgentMain;

function thread(
  id: string,
  title: string,
  membership: ThreadAgentMain | null,
): OrchestrationV2AppThread {
  const threadId = ThreadId.make(id);
  return {
    createdBy: "user",
    creationSource: "web",
    id: threadId,
    projectId,
    title,
    providerInstanceId,
    modelSelection: { instanceId: providerInstanceId, model: "gpt-5.4" },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    activeProviderThreadId: null,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
    forkedFrom: null,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    lastVisitedAt: null,
    deletedAt: null,
    ...(membership === null ? {} : { agent: membership }),
  };
}

function demote(previousTitle: string) {
  const previous = thread("previous", previousTitle, agent) as ThreadAgentMainThread;
  const next = thread("next", "Session next", null);
  const plan = planThreadAgentChange({
    command: {
      type: "thread.agent.set",
      commandId: CommandId.make("takeover"),
      threadId: next.id,
      agent,
      takeOver: true,
    },
    thread: next,
    mains: [previous],
    now,
  });
  if ("refused" in plan) return plan.refused;
  return plan.threads.find((candidate) => candidate.id === previous.id)?.title;
}

it.effect("prefixes a demoted main once", () =>
  Effect.sync(() => {
    assert.equal(demote("AGENT_RELEASE_DESK"), "Previous AGENT_RELEASE_DESK");
    assert.equal(demote("Previous AGENT_RELEASE_DESK"), "Previous AGENT_RELEASE_DESK");
  }),
);

it.effect("retitles a PR 26 AGENT_ main thread to the persona", () =>
  Effect.sync(() => {
    const current = thread("main", "AGENT_RELEASE_DESK", agent) as ThreadAgentMainThread;
    const plan = planThreadAgentChange({
      command: {
        type: "thread.agent.set",
        commandId: CommandId.make("retitle"),
        threadId: current.id,
        agent,
      },
      thread: current,
      mains: [current],
      now,
    });
    if ("refused" in plan) return assert.fail(plan.refused);
    assert.equal(plan.threads[0]?.title, "Release Desk");
  }),
);
