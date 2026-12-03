// @effect-diagnostics nodeBuiltinImport:off -- Temporary Git fixture.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import { afterEach, vi } from "vite-plus/test";

import { claudeCodeThreads, readClaudeCodeProject } from "./ClaudeCodeSource.ts";

const sdk = vi.hoisted(() => ({
  getSessionInfo: vi.fn(),
  getSessionMessages: vi.fn(),
  listSessions: vi.fn(),
}));
vi.mock("@anthropic-ai/claude-agent-sdk", () => sdk);

const ROOT_SESSION = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const WORKTREE_SESSION = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const OTHER_SESSION = "cccccccc-cccc-4ccc-cccc-cccccccccccc";
const T3_SESSION = "dddddddd-dddd-4ddd-dddd-dddddddddddd";
const fixtureRoots: string[] = [];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  for (const fixture of fixtureRoots.splice(0)) {
    NodeFS.rmSync(fixture, { recursive: true, force: true });
  }
});

function fixture() {
  const scratch = NodeFS.realpathSync(
    NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "claude-import-")),
  );
  fixtureRoots.push(scratch);
  const root = NodePath.join(scratch, "repo");
  const profile = NodePath.join(scratch, "profile");
  NodeFS.mkdirSync(root);
  NodeFS.mkdirSync(profile);
  vi.stubEnv("CLAUDE_CONFIG_DIR", profile);
  return { scratch, root, profile };
}

function metadata(sessionId: string, cwd: string) {
  return {
    sessionId,
    cwd,
    summary: "Claude task",
    fileSize: 256,
    lastModified: 2000,
    createdAt: 1000,
  };
}

function git(dir: string, ...args: readonly string[]) {
  return NodeChildProcess.execFileSync("git", ["-C", dir, ...args], {
    stdio: "ignore",
  });
}

it.effect(
  "selects exact sessions and verified sibling worktrees while excluding T3 continuations",
  () =>
    Effect.gen(function* () {
      const { scratch, root, profile } = fixture();
      const linked = NodePath.join(scratch, "linked");
      const unrelated = NodePath.join(scratch, "unrelated");
      const bucket = NodePath.join(profile, "projects", "bucket");
      NodeFS.mkdirSync(unrelated);
      NodeFS.mkdirSync(bucket, { recursive: true });
      NodeFS.writeFileSync(
        NodePath.join(bucket, `${T3_SESSION}.jsonl`),
        '{"entrypoint":"t3-code"}\n',
      );
      // A Desktop session later resumed in T3 is still a Desktop session.
      NodeFS.writeFileSync(
        NodePath.join(bucket, `${ROOT_SESSION}.jsonl`),
        '{"entrypoint":"claude-desktop"}\n{"entrypoint":"t3-code"}\n',
      );

      git(root, "init");
      git(
        root,
        "-c",
        "user.name=T3 Test",
        "-c",
        "user.email=t3@example.test",
        "commit",
        "--allow-empty",
        "-m",
        "fixture",
      );
      git(root, "worktree", "add", "--detach", linked);
      sdk.listSessions.mockResolvedValue([
        metadata(ROOT_SESSION, root),
        metadata(WORKTREE_SESSION, linked),
        metadata(OTHER_SESSION, unrelated),
        metadata(T3_SESSION, root),
      ]);
      sdk.getSessionMessages.mockResolvedValue([
        {
          uuid: "source-message",
          type: "user",
          timestamp: "2000-01-01T00:00:00Z",
          message: { content: "Keep this prompt" },
        },
        {
          uuid: "tool-result",
          type: "user",
          message: { content: [{ type: "tool_result", content: "Historical output" }] },
        },
        {
          uuid: "nested",
          type: "assistant",
          parent_agent_id: "agent",
          message: { content: "Ignore subagent item" },
        },
      ]);

      const project = yield* Effect.promise(() => readClaudeCodeProject(root));
      expect(project.profileKey).toBe(profile);
      expect(project.sessions.map(({ id, worktree }) => ({ id, worktree }))).toEqual([
        { id: ROOT_SESSION, worktree: null },
        { id: WORKTREE_SESSION, worktree: linked },
      ]);
      expect(sdk.listSessions).toHaveBeenCalledWith({
        dir: root,
        includeWorktrees: true,
        includeProgrammatic: false,
      });
      const outcomes = yield* Stream.runCollect(claudeCodeThreads(project, root, root));
      expect(outcomes).toMatchObject([
        {
          _tag: "Importable",
          thread: { messages: [{ sourceItemId: "source-message", text: "Keep this prompt" }] },
        },
        { _tag: "Importable", worktree: { path: linked } },
      ]);
    }),
);

it("resolves a UUID to one session inside the configured profile", async () => {
  const { root } = fixture();
  sdk.getSessionInfo.mockResolvedValue(metadata(ROOT_SESSION, root));
  sdk.listSessions.mockResolvedValue([metadata(ROOT_SESSION, root), metadata(OTHER_SESSION, root)]);
  const matched = await readClaudeCodeProject(ROOT_SESSION);
  expect(matched.sessions.map(({ id }) => id)).toEqual([ROOT_SESSION]);
  await expect(readClaudeCodeProject("relative/path")).rejects.toThrow("absolute workspace path");
});
