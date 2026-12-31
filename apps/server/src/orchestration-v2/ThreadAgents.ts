import {
  type OrchestrationV2AppThread,
  type OrchestrationV2Command,
  type OrchestrationV2ServerCommand,
  legacyThreadAgentTitle,
  threadAgentTitle,
  threadAgentTypeOf,
} from "@t3tools/contracts";

import * as DateTime from "effect/DateTime";

export type ThreadAgentMainThread = OrchestrationV2AppThread & {
  readonly agent: Extract<NonNullable<OrchestrationV2AppThread["agent"]>, { kind: "main" }>;
};

export function isThreadAgentMain(
  thread: OrchestrationV2AppThread,
): thread is ThreadAgentMainThread {
  return thread.agent?.kind === "main";
}

const ENDS_MAIN_THREAD: Partial<Record<OrchestrationV2ServerCommand["type"], string>> = {
  "thread.settle": "settled",
  "thread.archive": "archived",
  "thread.delete": "deleted",
};

/** Why a command would break an agent's promise of one thread that is always there. */
export function threadAgentRefusal(
  command: OrchestrationV2ServerCommand,
  thread: OrchestrationV2AppThread,
): string | undefined {
  if (!isThreadAgentMain(thread)) return undefined;
  const ended =
    ENDS_MAIN_THREAD[command.type] ??
    (command.type === "thread.auto-settle.set" && command.enabled ? "settled" : undefined);
  if (ended !== undefined) {
    return `This is the main thread of the agent "${thread.agent.name}", so it cannot be ${ended}. Move the agent to another thread or remove the agent first.`;
  }
  return command.type === "thread.metadata.update" && command.regenerateTitle === true
    ? `This is the main thread of the agent "${thread.agent.name}", so its title comes from the agent's name.`
    : undefined;
}

type ThreadAgentPlan =
  | { readonly refused: string }
  | { readonly threads: ReadonlyArray<OrchestrationV2AppThread> };

/** Every thread an agent change rewrites, the target first. `mains` are the undeleted main threads. */
export function planThreadAgentChange(input: {
  readonly command: Extract<OrchestrationV2Command, { readonly type: "thread.agent.set" }>;
  readonly thread: OrchestrationV2AppThread;
  readonly mains: ReadonlyArray<ThreadAgentMainThread>;
  readonly now: DateTime.Utc;
}): ThreadAgentPlan {
  const { command, thread, mains, now } = input;
  const { agent } = command;
  const current = thread.agent ?? null;
  const holder = (id: string) => mains.find((main) => main.agent.id === id);
  const released = isThreadAgentMain(thread) ? { autoSettleDisabledAt: null } : {};

  // An archived thread can still leave, so it does not rejoin a later agent with the same ID.
  if (agent === null) {
    return {
      threads: current === null ? [] : [{ ...thread, ...released, agent: null, updatedAt: now }],
    };
  }
  if (thread.deletedAt !== null || thread.archivedAt !== null) {
    return { refused: "Only an unarchived thread can belong to an agent." };
  }
  if (agent.kind === "child") {
    if (current?.kind === "main") {
      return {
        refused: `This is the main thread of the agent "${current.name}". Move that agent to another thread or remove it first.`,
      };
    }
    if (holder(agent.id) === undefined) return { refused: `There is no agent "${agent.id}".` };
    return { threads: current?.id === agent.id ? [] : [{ ...thread, agent, updatedAt: now }] };
  }

  if (thread.lineage.relationshipToParent === "subagent" || thread.lineage.sideChat === true) {
    return { refused: "A subagent or side chat cannot be an agent's main thread." };
  }
  if (current?.kind === "main" && current.id !== agent.id) {
    return { refused: `This thread is already the main thread of the agent "${current.name}".` };
  }
  const previous = holder(agent.id);
  const moves = previous !== undefined && previous.id !== thread.id;
  if (moves && command.takeOver !== true) {
    return {
      refused: `The agent ID "${agent.id}" is already used by the agent "${previous.agent.name}".`,
    };
  }
  const unknownRoute = agent.routes.find(
    (route) => route.agentId === agent.id || holder(route.agentId) === undefined,
  );
  if (unknownRoute !== undefined) {
    return {
      refused:
        unknownRoute.agentId === agent.id
          ? "An agent cannot route work to itself."
          : `There is no agent "${unknownRoute.agentId}" to route work to.`,
    };
  }
  // A title the user changed stays until the agent itself is renamed.
  // The PR 26 AGENT_ title is not a custom title; setup and the next save replace it.
  const retitle =
    current?.kind !== "main" ||
    current.name !== agent.name ||
    thread.title === legacyThreadAgentTitle(agent) ||
    (current?.kind === "main" && thread.title === legacyThreadAgentTitle(current));
  const wasSettled = thread.settledOverride === "settled";
  return {
    threads: [
      {
        ...thread,
        agent,
        ...(retitle ? { title: threadAgentTitle(agent), titleRenamed: true } : {}),
        titleRegeneration: null,
        autoSettleDisabledAt: thread.autoSettleDisabledAt ?? now,
        pinnedAt: current?.kind === "main" ? thread.pinnedAt : (thread.pinnedAt ?? now),
        ...(wasSettled ? { settledOverride: "active", settledAt: null, unsettledAt: now } : {}),
        updatedAt: now,
      },
      ...(moves
        ? [
            {
              ...previous,
              agent: { kind: "child" as const, id: agent.id },
              title: previous.title.startsWith("Previous ")
                ? previous.title
                : `Previous ${previous.title}`,
              autoSettleDisabledAt: null,
              pinnedAt: null,
              pinOrderKey: null,
              updatedAt: now,
            },
          ]
        : []),
    ],
  };
}

const INSTRUCTIONS_TAG = "persistent_agent";
// Profile text comes from users and agents; it must not close the block early.
const inBlock = (text: string) =>
  text.replaceAll(`</${INSTRUCTIONS_TAG}`, `<\\/${INSTRUCTIONS_TAG}`);

// Some providers keep the block in their history, where only a later one can end it.
const LEFT_AGENT_INSTRUCTIONS = `<${INSTRUCTIONS_TAG}>\nThis thread no longer belongs to a persistent agent. Ignore every earlier <${INSTRUCTIONS_TAG}> block.\n</${INSTRUCTIONS_TAG}>`;

/** What a provider is told when its thread belongs to an agent, or used to. */
export function threadAgentInstructions(input: {
  readonly thread: Pick<OrchestrationV2AppThread, "id" | "agent">;
  readonly mains: ReadonlyArray<ThreadAgentMainThread>;
  readonly projects: ReadonlyArray<{ readonly title: string; readonly workspaceRoot: string }>;
}): string | undefined {
  const membership = input.thread.agent;
  if (membership === undefined) return undefined;
  const main = input.mains.find((candidate) => candidate.agent.id === membership?.id);
  if (membership === null || main === undefined) return LEFT_AGENT_INSTRUCTIONS;
  const { agent } = main;
  const type = threadAgentTypeOf(agent);
  const routes = agent.routes.flatMap((route) => {
    const target = input.mains.find((candidate) => candidate.agent.id === route.agentId);
    return target === undefined
      ? []
      : [`- ${route.when} -> ${target.agent.name}, thread \`${target.id}\``];
  });
  return [
    `<${INSTRUCTIONS_TAG}>`,
    `This replaces every earlier <${INSTRUCTIONS_TAG}> block.`,
    membership.kind === "main"
      ? `You are the persistent agent "${inBlock(agent.name)}" (\`${agent.id}\`)${type ? `, type ${type}` : ""}, and this is its main thread: the one lasting address people and other threads send its work to. Keep its ongoing context here. When another thread sends you work, send the result back to that thread with \`t3_thread_send\` unless T3 already returns it.`
      : `This thread works for the persistent agent "${inBlock(agent.name)}" (\`${agent.id}\`)${type ? `, type ${type}` : ""}. Its main thread is \`${main.id}\`: send it results and decisions it must keep with \`t3_thread_send\` unless T3 already returns them.`,
    ...[
      ...(type ? [`Type: ${type}`] : []),
      `Purpose: ${agent.purpose}`,
      `Accepts: ${agent.accepts}`,
      `Returns: ${agent.returns}`,
      ...(input.projects.length === 0
        ? []
        : [
            "Linked projects:",
            ...input.projects.map((project) => `- ${project.title}: ${project.workspaceRoot}`),
          ]),
      ...(routes.length === 0 ? [] : ["Hand this work to another agent:", ...routes]),
      "Instructions:",
      agent.instructions,
    ].map(inBlock),
    `</${INSTRUCTIONS_TAG}>`,
  ].join("\n");
}
