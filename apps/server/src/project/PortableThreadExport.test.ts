import { ProjectId, ThreadId, TurnItemId } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";

import { makePortableThreadExport } from "./PortableThreadExport.ts";

it("exports ordered conversation text with its original position and workspace", () => {
  const threadId = ThreadId.make("thread:source");
  const projectId = ProjectId.make("project:source");
  const updatedAt = "2026-11-30T00:00:00.000Z";
  const base = {
    sourceThreadId: threadId,
    status: "completed",
    visibility: "local",
    textTruncated: false,
    updatedAt,
  } as const;
  const exported = makePortableThreadExport(
    { threadId, projectId, title: "Session", updatedAt, worktreePath: "/worktree" },
    { workspaceRoot: "/project" },
    [
      {
        ...base,
        itemId: TurnItemId.make("answer"),
        position: 8,
        type: "assistant_message",
        text: "Answer",
        textTruncated: true,
      },
      {
        ...base,
        itemId: TurnItemId.make("command"),
        position: 7,
        type: "command_execution",
        text: "Command",
      },
      {
        ...base,
        itemId: TurnItemId.make("question"),
        position: 6,
        type: "user_message",
        text: "Question",
      },
      {
        ...base,
        itemId: TurnItemId.make("synthetic"),
        position: 5,
        type: "user_message",
        text: "Synthetic",
        visibility: "synthetic",
      },
      {
        ...base,
        itemId: TurnItemId.make("partial"),
        position: 9,
        type: "assistant_message",
        text: "Partial",
        status: "running",
      },
    ],
    true,
  );

  expect(exported.historyIsInert).toBe(true);
  expect(exported.olderHistoryOmitted).toBe(true);
  expect(exported.source).toMatchObject({
    threadId,
    projectId,
    workspaceRoot: "/project",
    workingDirectory: "/worktree",
  });
  expect(
    exported.messages.map(({ itemId, role, position, textTruncated }) => ({
      itemId,
      role,
      position,
      textTruncated,
    })),
  ).toEqual([
    { itemId: "question", role: "user", position: 6, textTruncated: false },
    { itemId: "answer", role: "assistant", position: 8, textTruncated: true },
  ]);
});
