import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef, ThreadAgent } from "@t3tools/contracts";
import { msg } from "gt-react";

import { openThreadAgentDialog } from "../components/ThreadAgentDialog";
import { stackedThreadToast, toastManager } from "../components/ui/toast";
import { m } from "../i18n/messages";
import { readLocalApi } from "../localApi";
import { readAgentMainThreads, readThreadShell } from "../state/entities";
import { threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { agentMainOf, assignedAgentId, type ThreadAgentActionId } from "../threadAgents";

/** Runs a choice from a thread's Agent menu. */
export function useThreadAgentActions() {
  const setAgent = useOrchestrationCommand(threadEnvironment.setAgent, { reportFailure: false });

  return async (threadRef: ScopedThreadRef, action: ThreadAgentActionId) => {
    const thread = readThreadShell(threadRef);
    if (!thread) return;
    const main = agentMainOf(thread, readAgentMainThreads());
    if (action === "agent:setup" || action === "agent:promote") {
      openThreadAgentDialog({
        environmentId: thread.environmentId,
        thread,
        profileFrom: main === null ? null : scopeThreadRef(main.environmentId, main.id),
      });
      return;
    }
    const { agent: current } = thread;
    if (current?.kind === "main") {
      const confirmed = await settlePromise(async () =>
        readLocalApi()?.dialogs.confirm(
          [
            m(msg('Remove the agent "{agent}"?', { agent: current.name })),
            m(
              msg(
                "Its instructions and routes are deleted. The thread and its history stay, and its other threads become ordinary threads.",
              ),
            ),
          ].join("\n"),
          { variant: "destructive" },
        ),
      );
      if (confirmed._tag === "Failure" || confirmed.value !== true) return;
    }
    const id = assignedAgentId(action);
    const agent: ThreadAgent | null = id === null ? null : { kind: "child", id };
    const result = await setAgent({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, agent },
    });
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: m(msg("Could not change the agent")),
        description:
          thrownErrorMessage(squashAtomCommandFailure(result), m) ?? m(msg("An error occurred.")),
      }),
    );
  };
}
