import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { ProjectId, TrimmedNonEmptyString } from "./baseSchemas.ts";

/**
 * A persistent agent is a thread that stays open as one fixed endpoint. Its profile lives on that
 * main thread, so the thread ID is the address others route to. Child threads only name the agent.
 */
const THREAD_AGENT_ID_MAX_LENGTH = 64;
export const THREAD_AGENT_INSTRUCTIONS_MAX_LENGTH = 12_000;

/** Fixed when the agent is created. Renaming the agent keeps it, so routes and children hold. */
export const ThreadAgentId = TrimmedNonEmptyString.check(
  Schema.isMaxLength(THREAD_AGENT_ID_MAX_LENGTH),
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
);
export type ThreadAgentId = typeof ThreadAgentId.Type;

const agentText = (maxLength: number) => TrimmedNonEmptyString.check(Schema.isMaxLength(maxLength));

/** Work this agent hands to another agent instead of doing itself. */
export const ThreadAgentRoute = Schema.Struct({
  when: agentText(300),
  agentId: ThreadAgentId,
});
export type ThreadAgentRoute = typeof ThreadAgentRoute.Type;

const summaryFields = {
  kind: Schema.Literal("main"),
  id: ThreadAgentId,
  name: agentText(80),
  purpose: agentText(500),
  /** What others may send to this agent. */
  accepts: agentText(1_000),
  /** What the sender gets back. */
  returns: agentText(1_000),
  projectIds: Schema.Array(ProjectId).check(Schema.isMaxLength(50)),
  routes: Schema.Array(ThreadAgentRoute).check(Schema.isMaxLength(50)),
};

export const ThreadAgentMain = Schema.Struct({
  ...summaryFields,
  instructions: agentText(THREAD_AGENT_INSTRUCTIONS_MAX_LENGTH),
});
export type ThreadAgentMain = typeof ThreadAgentMain.Type;

export const ThreadAgentChild = Schema.Struct({ kind: Schema.Literal("child"), id: ThreadAgentId });
export type ThreadAgentChild = typeof ThreadAgentChild.Type;

export const ThreadAgent = Schema.Union([ThreadAgentMain, ThreadAgentChild]);
export type ThreadAgent = typeof ThreadAgent.Type;

/** What thread lists carry: every list update would otherwise resend the instructions. */
export const ThreadAgentMainSummary = Schema.Struct(summaryFields);
export type ThreadAgentMainSummary = typeof ThreadAgentMainSummary.Type;
export const ThreadAgentSummary = Schema.Union([ThreadAgentMainSummary, ThreadAgentChild]);
export type ThreadAgentSummary = typeof ThreadAgentSummary.Type;

/** Lenient on read, so a later profile rule never fails a whole thread or list. */
export const StoredThreadAgent = Schema.NullOr(ThreadAgent).pipe(
  Schema.catchDecoding(() => Effect.succeedSome(null)),
);
export const StoredThreadAgentSummary = Schema.NullOr(ThreadAgentSummary).pipe(
  Schema.catchDecoding(() => Effect.succeedSome(null)),
);

export function threadAgentSummary(agent: ThreadAgent): ThreadAgentSummary {
  if (agent.kind === "child") return agent;
  const { instructions: _instructions, ...summary } = agent;
  return summary;
}

const words = (name: string) =>
  name
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word !== "");

/** Empty when the name has no letters or digits that can form an ID. */
export function threadAgentIdFromName(name: string): string {
  return words(name)
    .join("-")
    .toLowerCase()
    .slice(0, THREAD_AGENT_ID_MAX_LENGTH)
    .replace(/-+$/, "");
}

/** The main thread's title. The prefix makes a plain title search for "agent" find every agent. */
export function threadAgentTitle(agent: Pick<ThreadAgentMainSummary, "id" | "name">): string {
  const name = words(agent.name);
  return `AGENT_${(name.length === 0 ? agent.id.split("-") : name).join("_").toUpperCase()}`;
}
