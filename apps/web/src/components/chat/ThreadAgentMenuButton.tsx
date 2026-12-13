import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope, type ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { BotIcon, ChevronDownIcon } from "lucide-react";

import { useThreadAgentActions } from "~/hooks/useThreadAgentActions";
import { cn } from "~/lib/utils";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { readLocalApi } from "../../localApi";
import { useAgentMainThreads, useQuietThreadShell, useServerConfigs } from "../../state/entities";
import { useEnvironmentScope } from "../../state/session";
import { agentMainOf, buildThreadAgentMenuItems } from "../../threadAgents";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** Shows which agent a thread belongs to, and changes it. */
export function ThreadAgentMenuButton({ threadRef }: { threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const thread = useQuietThreadShell(threadRef);
  const mains = useAgentMainThreads();
  const supported =
    useServerConfigs().get(threadRef.environmentId)?.environment.capabilities.threadAgents === true;
  const canOperate = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const runAgentAction = useThreadAgentActions();
  if (!supported || thread === null || thread.lineage.relationshipToParent === "subagent") {
    return null;
  }
  const main = agentMainOf(thread, mains);
  const isMain = thread.agent?.kind === "main";
  const label =
    main === null
      ? gt("Agent: none")
      : isMain
        ? gt("Main thread of the agent {name}", { name: main.agent.name })
        : gt("Agent: {name}", { name: main.agent.name });
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            aria-haspopup="menu"
            disabled={!canOperate}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const source = contextMenuSourceOf(event);
              void (async () => {
                const clicked = await settlePromise(
                  async () =>
                    (await readLocalApi()?.contextMenu.show(
                      buildThreadAgentMenuItems(thread, mains),
                      { x: rect.left, y: rect.bottom + 4 },
                      source,
                    )) ?? null,
                );
                if (clicked._tag === "Failure" || clicked.value === null) return;
                await runAgentAction(threadRef, clicked.value);
              })();
            }}
            className={cn(
              "inline-flex h-6 max-w-40 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default",
              isMain
                ? "bg-info/8 text-info-foreground enabled:hover:bg-info/16 dark:bg-info/16"
                : "text-muted-foreground enabled:hover:bg-accent enabled:hover:text-foreground",
            )}
          />
        }
      >
        <BotIcon aria-hidden className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate max-sm:sr-only">
          {main === null ? <T>No agent</T> : main.agent.name}
        </span>
        <ChevronDownIcon aria-hidden className="size-3 shrink-0" />
      </TooltipTrigger>
      <TooltipPopup side="bottom">{label}</TooltipPopup>
    </Tooltip>
  );
}
