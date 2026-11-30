import type {
  OrchestratorMcpThreadReadResult,
  OrchestratorMcpThreadTimelineItem,
} from "@t3tools/contracts";

export const PORTABLE_EXPORT_ITEM_LIMIT = 40;
export const PORTABLE_EXPORT_ITEM_CHAR_LIMIT = 2_000;

type ExportItem = Pick<
  OrchestratorMcpThreadTimelineItem,
  | "itemId"
  | "position"
  | "sourceThreadId"
  | "status"
  | "text"
  | "textTruncated"
  | "type"
  | "updatedAt"
  | "visibility"
>;

type ExportThread = Pick<
  OrchestratorMcpThreadReadResult["thread"],
  "projectId" | "threadId" | "title" | "updatedAt" | "worktreePath"
>;

export function makePortableThreadExport(
  thread: ExportThread,
  project: { readonly workspaceRoot: string },
  items: ReadonlyArray<ExportItem>,
  olderHistoryOmitted: boolean,
) {
  const messages = items
    .filter(
      (item) =>
        item.status === "completed" &&
        item.visibility !== "synthetic" &&
        (item.type === "user_message" || item.type === "assistant_message") &&
        typeof item.text === "string" &&
        item.text.length > 0,
    )
    .sort((a, b) => a.position - b.position)
    .map(({ itemId, position, sourceThreadId, text, textTruncated, type, updatedAt }) => ({
      itemId,
      position,
      sourceThreadId,
      role: type === "user_message" ? "user" : "assistant",
      text,
      textTruncated,
      updatedAt,
    }));

  return {
    format: "t3.portable-thread-history",
    version: 1,
    historyIsInert: true,
    source: {
      threadId: thread.threadId,
      projectId: thread.projectId,
      title: thread.title,
      updatedAt: thread.updatedAt,
      workspaceRoot: project.workspaceRoot,
      workingDirectory: thread.worktreePath ?? project.workspaceRoot,
    },
    olderHistoryOmitted,
    messages,
  } as const;
}
