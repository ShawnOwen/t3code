import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";
import { BotIcon } from "lucide-react";

import { useAgentMainThreads } from "../../state/entities";
import { agentMainOf, agentNameFromTitle, threadAgentType } from "../../threadAgents";
import { Badge } from "../ui/badge";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** Marks a durable agent or its sessions with persona, routing ID, and type when known. */
export function ThreadAgentBadge({
  thread,
}: {
  thread: Pick<EnvironmentThreadShell, "environmentId" | "agent" | "title">;
}) {
  return thread.agent || agentNameFromTitle(thread.title) !== null ? (
    <AgentBadge thread={thread} />
  ) : null;
}

function AgentBadge({ thread }: Parameters<typeof ThreadAgentBadge>[0]) {
  const gt = useGT();
  const main = agentMainOf(thread, useAgentMainThreads());
  const unsetName = thread.agent ? null : agentNameFromTitle(thread.title);
  if (main === null && unsetName === null) return null;
  const name = main?.agent.name ?? unsetName ?? "";
  const routingId = main?.agent.id ?? null;
  const type = main === null ? null : threadAgentType(main.agent);
  const isMain = thread.agent?.kind === "main";
  const kindLabel = isMain ? gt("Durable") : unsetName !== null ? gt("Not set up") : gt("Task");
  return (
    <SharedTooltipTrigger
      render={<Badge size="sm" variant={isMain ? "info" : "outline"} className="max-w-44" />}
      label={
        isMain
          ? gt("Durable agent {name} ({id})", { name, id: routingId ?? name })
          : gt("Agent: {name}", { name })
      }
    >
      <BotIcon aria-hidden />
      <span className="min-w-0 truncate">{name}</span>
      {routingId === null ? null : (
        <span className="min-w-0 truncate text-muted-foreground">{routingId}</span>
      )}
      <span className="shrink-0">{kindLabel}</span>
      {type === null ? null : <span className="shrink-0 capitalize">{type}</span>}
    </SharedTooltipTrigger>
  );
}
