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

import {
  planThreadAgentChange,
  threadAgentRefusal,
  type ThreadAgentMainThread,
} from "./ThreadAgents.ts";

const now = DateTime.makeUnsafe("2026-07-24T09:00:00.000Z");
const projectId = ProjectId.make("project:thread-agents");
const providerInstanceId = ProviderInstanceId.make("codex");
const agent = {
  kind: "main",
  id: ThreadAgentId.make("release-desk"),
  name: "Release Desk",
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

it.effect("refuses archive on a durable main and allows it on an AGENT_ titled task", () =>
  Effect.sync(() => {
    const main = thread("main", "AGENT_RELEASE_DESK", agent);
    const titled = thread("titled", "AGENT_RELEASE_DESK", null);
    assert.match(
      threadAgentRefusal(
        { type: "thread.archive", commandId: CommandId.make("archive-main"), threadId: main.id },
        main,
      ) ?? "",
      /cannot be archived/,
    );
    assert.equal(
      threadAgentRefusal(
        {
          type: "thread.archive",
          commandId: CommandId.make("archive-titled"),
          threadId: titled.id,
        },
        titled,
      ),
      undefined,
    );
  }),
);

it.effect("clears done when a task becomes or leaves an agent main", () =>
  Effect.sync(() => {
    const open = {
      ...thread("task", "Ship it", null),
      taskDoneAt: now,
      definitionOfDone: "Shipped",
      settledOverride: "settled" as const,
      settledAt: now,
    };
    const promoted = planThreadAgentChange({
      command: {
        type: "thread.agent.set",
        commandId: CommandId.make("promote"),
        threadId: open.id,
        agent,
      },
      thread: open,
      mains: [],
      now,
    });
    if ("refused" in promoted) throw new Error(promoted.refused);
    assert.equal(promoted.threads[0]?.taskDoneAt, null);
    assert.equal(promoted.threads[0]?.definitionOfDone, null);
    assert.equal(promoted.threads[0]?.settledOverride, "active");

    const removed = planThreadAgentChange({
      command: {
        type: "thread.agent.set",
        commandId: CommandId.make("remove"),
        threadId: open.id,
        agent: null,
      },
      thread: { ...open, agent },
      mains: [],
      now,
    });
    if ("refused" in removed) throw new Error(removed.refused);
    assert.equal(removed.threads[0]?.agent, null);
    assert.equal(removed.threads[0]?.taskDoneAt, null);
  }),
);
