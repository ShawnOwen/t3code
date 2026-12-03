// @effect-diagnostics nodeBuiltinImport:off -- Local SDK environment and path identity.
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import {
  getSessionInfo,
  getSessionMessages,
  listSessions,
  type SDKSessionInfo,
} from "@anthropic-ai/claude-agent-sdk";
import { AgentSessionScanError, ProviderInstanceId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import type { AgentSessionRecentThread, AgentSessionThreadMessage } from "./AgentSessionScanner.ts";

const MAX_HISTORY_BYTES = 64 * 1024 * 1024;
const MAX_MESSAGES = 200;
const MAX_MESSAGE_BYTES = 128 * 1024;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const exec = NodeUtil.promisify(NodeChildProcess.execFile);
const instance = ProviderInstanceId.make("claudeAgent");

export interface ClaudeCodeSession {
  readonly id: string;
  readonly title: string;
  readonly cwd: string;
  readonly workspaceRoot: string;
  readonly worktree: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly branch: string | null;
  readonly archivedAt: null;
  readonly fileSize: number | undefined;
  readonly transcriptPath: string | null;
}

export interface ClaudeCodeProjectSelection {
  readonly id: string;
  readonly name: string;
  readonly profileKey: string;
  readonly roots: readonly string[];
  readonly sessions: readonly ClaudeCodeSession[];
}

const timestamp = (ms: number) => DateTime.formatIso(DateTime.makeUnsafe(ms));

async function gitWorktrees(root: string): Promise<ReadonlySet<string>> {
  try {
    const result = await exec("git", ["-C", root, "worktree", "list", "--porcelain", "-z"], {
      timeout: 5_000,
      maxBuffer: 1024 * 1024,
    });
    const paths = result.stdout.split("\0").filter((line) => line.startsWith("worktree "));
    const canonical = await Promise.all(
      paths.map((line) => NodeFSP.realpath(line.slice("worktree ".length)).catch(() => null)),
    );
    return new Set(canonical.filter((value): value is string => value !== null));
  } catch {
    return new Set();
  }
}

function sessionInfo(
  info: SDKSessionInfo,
  root: string,
  worktree: string | null,
  transcriptPath: string | null,
): ClaudeCodeSession {
  return {
    id: info.sessionId,
    title: info.customTitle?.trim() || info.summary.trim() || "Imported Claude Code session",
    cwd: info.cwd ?? root,
    workspaceRoot: root,
    worktree,
    createdAt: timestamp(info.createdAt ?? info.lastModified),
    updatedAt: timestamp(info.lastModified),
    branch: info.gitBranch ?? null,
    archivedAt: null,
    fileSize: info.fileSize,
    transcriptPath,
  };
}

async function locateTranscript(profile: string, info: SDKSessionInfo): Promise<string | null> {
  if (!UUID.test(info.sessionId)) return null;
  const projects = NodePath.join(profile, "projects");
  let best: { path: string; distance: number } | undefined;
  const pattern = `*/${info.sessionId}.jsonl`;
  for await (const relative of NodeFSP.glob(pattern, { cwd: projects })) {
    const file = await NodeFSP.realpath(NodePath.join(projects, relative)).catch(() => null);
    if (file === null || NodePath.relative(projects, file).startsWith("..")) continue;
    const stats = await NodeFSP.stat(file).catch(() => null);
    if (stats === null || !stats.isFile()) continue;
    const distance = Math.abs(stats.mtimeMs - info.lastModified);
    if (best === undefined || distance < best.distance) best = { path: file, distance };
  }
  return best?.path ?? null;
}

async function hasT3Origin(file: string): Promise<boolean> {
  const handle = await NodeFSP.open(file, "r").catch(() => null);
  if (handle === null) return false;
  try {
    const prefix = Buffer.alloc(64 * 1024);
    const { bytesRead } = await handle.read(prefix, 0, prefix.length, 0);
    // The first record names the app that started the session. Later records carry
    // the app that wrote them, so a linked session resumed in T3 still imports.
    const first = /"entrypoint"\s*:\s*"([^"]*)"/.exec(
      prefix.subarray(0, bytesRead).toString("utf8"),
    );
    return first?.[1] === "t3-code";
  } finally {
    await handle.close();
  }
}

export async function readClaudeCodeProject(selector: string): Promise<ClaudeCodeProjectSelection> {
  const selectedId = UUID.test(selector) ? selector : undefined;
  if (selectedId === undefined && !NodePath.isAbsolute(selector)) {
    throw new Error(
      "Select a Claude Code project by an absolute workspace path or a session UUID.",
    );
  }
  const selected = selectedId === undefined ? undefined : await getSessionInfo(selectedId);
  const sourcePath = selectedId === undefined ? selector : selected?.cwd;
  if (sourcePath === undefined || !NodePath.isAbsolute(sourcePath)) {
    throw new Error("The Claude Code session has no readable absolute working directory.");
  }
  const root = await NodeFSP.realpath(sourcePath);
  if (!(await NodeFSP.stat(root)).isDirectory())
    throw new Error("A Claude Code project root must be a directory.");
  const profile = NodePath.resolve(
    process.env.CLAUDE_CONFIG_DIR?.trim() || NodePath.join(NodeOS.homedir(), ".claude"),
  );
  const profileKey = await NodeFSP.realpath(profile).catch(() => profile);
  const linked = await gitWorktrees(root);
  const infos = await listSessions({
    dir: root,
    includeWorktrees: true,
    includeProgrammatic: false,
  });
  const sessions: ClaudeCodeSession[] = [];
  for (const info of infos) {
    if (selectedId !== undefined && info.sessionId !== selectedId) continue;
    if (info.cwd === undefined || !NodePath.isAbsolute(info.cwd)) continue;
    const cwd = await NodeFSP.realpath(info.cwd).catch(() => null);
    if (cwd !== null && (cwd === root || (linked.has(root) && linked.has(cwd)))) {
      const transcriptPath = await locateTranscript(profileKey, info);
      // The SDK excludes its standard headless entrypoints. T3 uses a custom entrypoint.
      if (transcriptPath !== null && (await hasT3Origin(transcriptPath))) continue;
      sessions.push(sessionInfo(info, root, cwd === root ? null : cwd, transcriptPath));
    }
  }
  if (sessions.length === 0) {
    throw new Error("No interactive Claude Code sessions match this workspace or session UUID.");
  }
  return { id: root, name: NodePath.basename(root) || root, profileKey, roots: [root], sessions };
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object") return {};
  return value as Record<string, unknown>;
}

function decodeClaudeCodeMessage(
  item: {
    readonly type: string;
    readonly uuid: string;
    readonly message: unknown;
    readonly timestamp?: unknown;
    readonly parent_agent_id?: string | null;
    readonly parent_tool_use_id?: string | null;
  },
  fallbackTime: string,
): (AgentSessionThreadMessage & { readonly sourceItemId: string }) | undefined {
  if (
    (item.type !== "user" && item.type !== "assistant") ||
    item.parent_agent_id ||
    item.parent_tool_use_id
  )
    return;
  const content = record(item.message).content;
  const text =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content
            .map(record)
            .flatMap((block) =>
              block.type === "text" && typeof block.text === "string" ? [block.text] : [],
            )
            .join("\n")
        : "";
  if (text.trim() === "" || Buffer.byteLength(text) > MAX_MESSAGE_BYTES) return;
  const parsed = typeof item.timestamp === "string" ? DateTime.make(item.timestamp) : undefined;
  return {
    role: item.type,
    text,
    createdAt: parsed?._tag === "Some" ? DateTime.formatIso(parsed.value) : fallbackTime,
    sourceItemId: item.uuid,
  };
}

async function readThread(
  project: ClaudeCodeProjectSelection,
  session: ClaudeCodeSession,
  destinationRoot: string,
): Promise<AgentSessionRecentThread> {
  // The SDK parses the chain before applying its page parameters. Bound its input.
  if (session.fileSize === undefined || session.fileSize > MAX_HISTORY_BYTES)
    return { _tag: "Skipped" };
  const items = await getSessionMessages(session.id, { dir: session.cwd });
  const transcript = items.flatMap((item) => {
    const message = decodeClaudeCodeMessage(item, session.createdAt);
    return message === undefined ? [] : [message];
  });
  const firstPrompt = transcript.find((message) => message.role === "user");
  const tail = transcript.slice(-(MAX_MESSAGES - 1));
  const messages =
    transcript.length <= MAX_MESSAGES || firstPrompt === undefined
      ? transcript.slice(-MAX_MESSAGES)
      : [firstPrompt, ...tail.filter((message) => message !== firstPrompt)];
  if (messages.length === 0) return { _tag: "Skipped" };
  return {
    _tag: "Importable",
    thread: {
      source: "claudeAgent",
      providerInstanceId: instance,
      providerSessionId: session.id,
      title: session.title,
      model: null,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      messages,
      omittedMessageCount: transcript.length - messages.length,
    },
    source: {
      provider: "claudeAgent",
      providerInstanceId: instance,
      providerSessionId: session.id,
      filePath: session.transcriptPath ?? project.profileKey,
      size: session.fileSize,
      mtimeMs: DateTime.toEpochMillis(DateTime.makeUnsafe(session.updatedAt)),
      device: 0,
      inode: null,
      birthtimeMs: null,
    },
    worktree:
      session.worktree !== null && session.workspaceRoot === destinationRoot
        ? { path: session.worktree, branch: session.branch }
        : null,
  };
}

export function claudeCodeThreads(
  project: ClaudeCodeProjectSelection,
  sourceRoot: string,
  destinationRoot: string,
): Stream.Stream<AgentSessionRecentThread, AgentSessionScanError> {
  return Stream.fromIterable(
    project.sessions.filter((session) => session.workspaceRoot === sourceRoot),
  ).pipe(
    Stream.mapEffect((session) =>
      Effect.tryPromise({
        try: () => readThread(project, session, destinationRoot),
        catch: (cause) => new AgentSessionScanError({ operation: "read-projects", cause }),
      }).pipe(
        Effect.catch((cause) =>
          Effect.logWarning("Could not read Claude Code session", {
            sessionId: session.id,
            cause,
          }).pipe(Effect.as<AgentSessionRecentThread>({ _tag: "Skipped" })),
        ),
      ),
    ),
  );
}
