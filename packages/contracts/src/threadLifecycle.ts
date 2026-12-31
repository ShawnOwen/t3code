/** A durable agent inbox is the main thread. Title prefixes are not durability. */
export function isDurableAgentMain(thread: {
  readonly agent?: { readonly kind?: string } | null;
}): boolean {
  return thread.agent?.kind === "main";
}

/** Every non-main session is a task, including subagents and unset-up AGENT_ titles. */
export function isTaskThread(thread: {
  readonly agent?: { readonly kind?: string } | null;
}): boolean {
  return !isDurableAgentMain(thread);
}

export function isTaskDone(thread: { readonly taskDoneAt?: unknown }): boolean {
  return thread.taskDoneAt != null;
}
