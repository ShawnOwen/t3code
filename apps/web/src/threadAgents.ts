import {
  type EnvironmentThreadShell,
  threadRuntimeIsActive,
} from "@t3tools/client-runtime/state/models";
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
type TitledAgentThread = AgentThread &
  Pick<EnvironmentThreadShell, "title"> & {
    readonly runtime?: EnvironmentThreadShell["runtime"];
  };

export type ThreadSessionKind = "durable" | "agent-session" | "task";

/** Identity may add `type` later. Read it when present; absence is valid. */
export function threadAgentType(agent: ThreadAgentMainSummary): string | null {
  const value = (agent as ThreadAgentMainSummary & { readonly type?: unknown }).type;
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export function threadSessionKind(thread: TitledAgentThread): ThreadSessionKind {
  if (thread.agent?.kind === "main") return "durable";
  if (thread.agent?.kind === "child" || unsetAgentName(thread) !== null) return "agent-session";
  return "task";
}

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

const AGENT_TITLE = /^AGENT[_\s]+(.+)$/s;
const NAME_END = /\s[-–—|·]\s|:\s|_\s|https?:/;
const SMALL_WORDS = new Set(["and", "for", "of", "or", "the", "to"]);

/**
 * The agent name in a title such as `AGENT_SLACK_FLEET`.
 * Only the all-caps prefix counts, so "Agent bridge handshake" stays an ordinary thread.
 */
export function agentNameFromTitle(title: string): string | null {
  const rest = AGENT_TITLE.exec(title.trim())?.[1];
  if (rest === undefined) return null;
  const words = (rest.split(NAME_END, 1)[0] ?? "").split(/[_\s]+/).filter(Boolean);
  // "DEVICE CONNECTIONS Track every cable" is a name followed by a description.
  const mixed = words.findIndex((word) => word !== word.toUpperCase());
  const name = (mixed >= 2 ? words.slice(0, mixed) : words)
    .map((word, index) => {
      if (word !== word.toUpperCase()) return word;
      const lower = word.toLowerCase();
      if (index > 0 && SMALL_WORDS.has(lower)) return lower;
      return word.length <= 3 ? word : lower.replace(/\p{L}/u, (letter) => letter.toUpperCase());
    })
    .join(" ")
    .slice(0, 80)
    .trim();
  return /[\p{L}\p{N}]/u.test(name) ? name : null;
}

/** The name to offer for a thread titled like an agent that was never set up. */
function unsetAgentName(thread: Pick<EnvironmentThreadShell, "agent" | "title">): string | null {
  return thread.agent ? null : agentNameFromTitle(thread.title);
}

export interface ThreadAgentDirectory {
  readonly agents: ReadonlyArray<{
    readonly main: ThreadAgentMainShell;
    readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  }>;
  readonly notSetUp: ReadonlyArray<{
    readonly thread: EnvironmentThreadShell;
    readonly name: string;
  }>;
}

/**
 * Each agent with its threads, then the threads only titled like one.
 * An agent is listed when its main thread or any of its threads is in `threads`.
 */
export function buildThreadAgentDirectory(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  mains: ReadonlyArray<ThreadAgentMainShell>,
): ThreadAgentDirectory {
  const threadsByMain = new Map<ThreadAgentMainShell, EnvironmentThreadShell[]>();
  const notSetUp: Array<ThreadAgentDirectory["notSetUp"][number]> = [];
  for (const thread of threads) {
    const main = agentMainOf(thread, mains);
    if (main) {
      const listed = threadsByMain.get(main) ?? [];
      if (thread.agent?.kind === "child") listed.push(thread);
      threadsByMain.set(main, listed);
    }
    const name = unsetAgentName(thread);
    if (name !== null) notSetUp.push({ thread, name });
  }
  return {
    agents: mains.flatMap((main) => {
      const listed = threadsByMain.get(main);
      return listed ? [{ main, threads: listed }] : [];
    }),
    notSetUp: notSetUp.sort((left, right) => left.name.localeCompare(right.name)),
  };
}

/** Stored as is: "all", "agents", "tasks", "durable", "none", or one agent's key. */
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
    stored === "tasks" ||
    stored === "durable" ||
    stored === "none" ||
    mains.some((main) => threadAgentFilterKey(main.environmentId, main.agent.id) === stored)
    ? stored
    : "all";
}

export function matchesThreadAgentFilter(
  thread: TitledAgentThread,
  filter: ThreadAgentFilter,
  mains: ReadonlyArray<ThreadAgentMainShell>,
): boolean {
  if (filter === "all") return true;
  const main = agentMainOf(thread, mains);
  if (filter === "agents") return main !== null || unsetAgentName(thread) !== null;
  if (filter === "tasks") return thread.agent?.kind !== "main";
  if (filter === "durable") {
    return thread.agent?.kind === "main" && threadRuntimeIsActive(thread.runtime);
  }
  return filter === "none"
    ? main === null
    : main !== null && threadAgentFilterKey(main.environmentId, main.agent.id) === filter;
}

export interface ThreadAgentRouteTarget {
  readonly when: string;
  readonly agentId: string;
  readonly main: ThreadAgentMainShell | null;
}

/** Downstream routes on a durable main. A missing target stays labeled and unlinked. */
export function threadAgentRouteTargets(
  thread: AgentThread,
  mains: ReadonlyArray<ThreadAgentMainShell>,
): ReadonlyArray<ThreadAgentRouteTarget> {
  const main = agentMainOf(thread, mains);
  if (main === null) return [];
  return main.agent.routes.map((route) => ({
    when: route.when,
    agentId: route.agentId,
    main:
      mains.find(
        (candidate) =>
          candidate.environmentId === thread.environmentId && candidate.agent.id === route.agentId,
      ) ?? null,
  }));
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
