import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  type ContextMenuItem,
  type EnvironmentId,
  ThreadAgentId,
  type ThreadAgentMainSummary,
} from "@t3tools/contracts";
import { msg } from "gt-react";

import { m, type MessageResolver } from "./i18n/messages";

export type ThreadAgentMainShell = EnvironmentThreadShell & {
  readonly agent: ThreadAgentMainSummary;
};

type AgentThread = Pick<EnvironmentThreadShell, "environmentId" | "agent">;

/** The main thread of each agent, by agent name. */
export function threadAgentMains(
  threads: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyArray<ThreadAgentMainShell> {
  return threads
    .filter((thread): thread is ThreadAgentMainShell => thread.agent?.kind === "main")
    .sort(
      (left, right) =>
        left.agent.name.localeCompare(right.agent.name) || left.id.localeCompare(right.id),
    );
}

/** The agent a thread belongs to. A child whose agent was removed belongs to none. */
export function agentMainOf(
  thread: AgentThread,
  mains: ReadonlyArray<ThreadAgentMainShell>,
): ThreadAgentMainShell | null {
  const id = thread.agent?.id;
  if (id === undefined) return null;
  return (
    mains.find((main) => main.environmentId === thread.environmentId && main.agent.id === id) ??
    null
  );
}

/** Stored as is: "all", "agents", "none", or one agent's key. */
export type ThreadAgentFilter = string;

export function threadAgentFilterKey(environmentId: EnvironmentId, agentId: string): string {
  return `agent:${environmentId}:${agentId}`;
}

/** Reads as all threads while the chosen agent is missing, so it returns with its machine. */
export function resolveThreadAgentFilter(
  stored: ThreadAgentFilter,
  mains: ReadonlyArray<ThreadAgentMainShell>,
): ThreadAgentFilter {
  return stored === "agents" ||
    stored === "none" ||
    mains.some((main) => threadAgentFilterKey(main.environmentId, main.agent.id) === stored)
    ? stored
    : "all";
}

export function matchesThreadAgentFilter(
  thread: AgentThread,
  filter: ThreadAgentFilter,
  mains: ReadonlyArray<ThreadAgentMainShell>,
): boolean {
  if (filter === "all") return true;
  if (filter === "agents") return thread.agent?.kind === "main";
  const main = agentMainOf(thread, mains);
  return filter === "none"
    ? main === null
    : main !== null && threadAgentFilterKey(main.environmentId, main.agent.id) === filter;
}

export type ThreadAgentActionId =
  | "agent:setup"
  | "agent:promote"
  | "agent:remove"
  | `agent:assign:${string}`;

const ASSIGN = "agent:assign:";

export function isThreadAgentAction(action: string): action is ThreadAgentActionId {
  return action.startsWith("agent:");
}

export function assignedAgentId(action: ThreadAgentActionId): ThreadAgentId | null {
  return action.startsWith(ASSIGN) ? ThreadAgentId.make(action.slice(ASSIGN.length)) : null;
}

/** What a thread's Agent menu offers, or none where its server has no agents. */
export function buildThreadAgentMenuItems(
  thread: AgentThread,
  mains: ReadonlyArray<ThreadAgentMainShell>,
  resolve: MessageResolver = m,
): ReadonlyArray<ContextMenuItem<ThreadAgentActionId>> {
  if (thread.agent?.kind === "main") {
    return [
      { id: "agent:setup", label: resolve(msg("Agent settings…")), icon: "settings" },
      {
        id: "agent:remove",
        label: resolve(msg("Remove agent")),
        icon: "trash",
        destructive: true,
        separatorBefore: true,
      },
    ];
  }
  const current = agentMainOf(thread, mains);
  const choices = mains.filter((main) => main.environmentId === thread.environmentId);
  return [
    ...choices.map((main) => ({
      id: `${ASSIGN}${main.agent.id}` as const,
      label: main.agent.name,
      checked: main === current,
    })),
    ...(choices.length === 0
      ? []
      : [
          {
            id: "agent:remove" as const,
            label: resolve(msg("No agent")),
            checked: current === null,
          },
        ]),
    current === null
      ? {
          id: "agent:setup",
          label: resolve(msg("Make this an agent…")),
          icon: "bot",
          separatorBefore: choices.length > 0,
        }
      : {
          id: "agent:promote",
          label: resolve(msg("Make this {agent}'s main thread…", { agent: current.agent.name })),
          icon: "bot",
          separatorBefore: true,
        },
  ];
}
