import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { T, useGT } from "gt-react";
import { BotIcon } from "lucide-react";

import { useAgentMainThreads } from "../../state/entities";
import { agentMainOf } from "../../threadAgents";
import { Badge } from "../ui/badge";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** Marks an agent's main thread, and names the agent on its other threads. */
export function ThreadAgentBadge({
  thread,
}: {
  thread: Pick<EnvironmentThreadShell, "environmentId" | "agent">;
}) {
  return thread.agent ? <AgentBadge thread={thread} /> : null;
}

function AgentBadge({ thread }: Parameters<typeof ThreadAgentBadge>[0]) {
  const gt = useGT();
  const main = agentMainOf(thread, useAgentMainThreads());
  if (main === null) return null;
  const { name } = main.agent;
  const isMain = thread.agent?.kind === "main";
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Badge size="sm" variant={isMain ? "info" : "outline"} className="max-w-28" />}
      >
        <BotIcon aria-hidden />
        <span className="min-w-0 truncate">{isMain ? <T>Agent</T> : name}</span>
      </TooltipTrigger>
      <TooltipPopup side="top">
        {isMain ? gt("Main thread of the agent {name}", { name }) : gt("Agent: {name}", { name })}
      </TooltipPopup>
    </Tooltip>
  );
}
