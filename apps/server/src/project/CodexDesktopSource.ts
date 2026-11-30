// @effect-diagnostics nodeBuiltinImport:off - Reads a local Desktop snapshot alongside a synchronous SQLite transaction.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";

import * as DateTime from "effect/DateTime";

import { normalizeProjectPathForComparison } from "@t3tools/shared/path";

export interface CodexDesktopProject {
  readonly id: string;
  readonly name: string;
  readonly roots: ReadonlyArray<string>;
}

export interface CodexDesktopSession {
  readonly id: string;
  readonly title: string;
  readonly cwd: string;
  readonly workspaceRoot: string | null;
  readonly membership: "explicit" | "workspace";
  readonly rolloutPath: string;
  readonly paginated: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt: string | null;
  readonly branch: string | null;
}

export interface CodexDesktopProjectSelection extends CodexDesktopProject {
  readonly sessions: ReadonlyArray<CodexDesktopSession>;
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function localRoots(values: unknown): string[] {
  return Array.isArray(values)
    ? [
        ...new Set(
          values.filter(
            (value): value is string => typeof value === "string" && NodePath.isAbsolute(value),
          ),
        ),
      ]
    : [];
}

function readDatabase<T>(
  databasePath: string,
  read: (database: NodeSqlite.DatabaseSync) => T,
): T | undefined {
  let database: NodeSqlite.DatabaseSync;
  try {
    database = new NodeSqlite.DatabaseSync(databasePath, { readOnly: true });
  } catch {
    return undefined;
  }
  try {
    database.exec("PRAGMA busy_timeout = 100; BEGIN");
    return read(database);
  } finally {
    database.close();
  }
}

function desktopState(home: string) {
  try {
    return record(
      JSON.parse(NodeFS.readFileSync(NodePath.join(home, ".codex-global-state.json"), "utf8")),
    );
  } catch (error) {
    if (record(error).code === "ENOENT") return {};
    throw error;
  }
}

function projectCatalog(
  home: string,
  state: Record<string, unknown>,
  database?: NodeSqlite.DatabaseSync,
) {
  const projects = new Map<string, CodexDesktopProject>();
  const aliases = new Map<string, string>();
  const migrated = record(
    record(state["app-server-project-id-by-legacy-project-id-by-host"])[`local:${home}`],
  );
  const nativeProjects = database
    ?.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'project_roots'")
    .get();
  if (nativeProjects && database) {
    const nativeRoots = new Map<unknown, unknown[]>();
    for (const row of database
      .prepare("SELECT project_id, path FROM project_roots ORDER BY position")
      .iterate()) {
      const roots = nativeRoots.get(row.project_id) ?? [];
      roots.push(row.path);
      nativeRoots.set(row.project_id, roots);
    }
    for (const row of database
      .prepare("SELECT id, name FROM projects ORDER BY position")
      .iterate()) {
      if (typeof row.id === "string" && typeof row.name === "string") {
        projects.set(row.id, {
          id: row.id,
          name: row.name,
          roots: localRoots(nativeRoots.get(row.id)),
        });
      }
    }
  }
  for (const [id, value] of Object.entries(record(state["local-projects"]))) {
    const local = record(value);
    if (typeof local.name !== "string") continue;
    const nativeId = migrated[id];
    if (typeof nativeId === "string" && projects.has(nativeId)) {
      aliases.set(id, nativeId);
    } else if (!projects.has(id)) {
      projects.set(id, { id, name: local.name, roots: localRoots(local.rootPaths) });
    }
  }
  return { projects, aliases };
}

export function discoverCodexDesktopProjects(home: string): ReadonlyArray<CodexDesktopProject> {
  const state = desktopState(home);
  return [
    ...(
      readDatabase(NodePath.join(home, "state_5.sqlite"), (database) =>
        projectCatalog(home, state, database),
      ) ?? projectCatalog(home, state)
    ).projects.values(),
  ];
}

function matchingRoot(roots: ReadonlyArray<string>, cwd: string): string | null {
  if (!NodePath.isAbsolute(cwd)) return null;
  return (
    roots
      .filter((root) => {
        const relative = NodePath.relative(root, cwd);
        return (
          relative === "" ||
          (!NodePath.isAbsolute(relative) &&
            relative !== ".." &&
            !relative.startsWith(`..${NodePath.sep}`))
        );
      })
      .sort((left, right) => right.length - left.length)[0] ?? null
  );
}

function timestamp(ms: number): string {
  return DateTime.formatIso(DateTime.makeUnsafe(ms));
}

export function readCodexDesktopProject(
  home: string,
  selector: string,
): CodexDesktopProjectSelection {
  const state = desktopState(home);
  const selected = readDatabase(NodePath.join(home, "state_5.sqlite"), (database) => {
    const { projects, aliases } = projectCatalog(home, state, database);
    const key = selector.trim();
    const byId = projects.get(aliases.get(key) ?? key);
    const matches = byId
      ? [byId]
      : [...projects.values()].filter(
          (project) =>
            project.name.toLowerCase() === key.toLowerCase() ||
            (NodePath.isAbsolute(key) &&
              project.roots.some(
                (root) =>
                  normalizeProjectPathForComparison(root) ===
                  normalizeProjectPathForComparison(key),
              )),
        );
    if (matches.length !== 1) {
      throw new Error(
        matches.length === 0
          ? `No Codex Desktop project matches "${selector}".`
          : `Multiple Codex Desktop projects match "${selector}". Select by ID: ${matches.map((project) => project.id).join(", ")}.`,
      );
    }
    const project = matches[0]!;
    const assignments = record(state["thread-project-assignments"]);
    const membershipHosts = record(state["thread-project-membership-host-ids"]);
    const projectless = new Set(
      Array.isArray(state["projectless-thread-ids"]) ? state["projectless-thread-ids"] : [],
    );
    const knownRoots = [...new Set([...projects.values()].flatMap((candidate) => candidate.roots))];
    const hints = Object.entries(state)
      .filter(
        ([key]) =>
          key === "thread-workspace-root-hints" ||
          key.startsWith("electron-owner-value:thread-workspace-root-hints:"),
      )
      .map(([, value]) => record(value));
    const columns = new Set(
      database
        .prepare("PRAGMA table_info(threads)")
        .all()
        .map((column) => column.name),
    );
    const rows = database.prepare(
      `SELECT id, ${columns.has("name") ? "COALESCE(NULLIF(name, ''), title) AS title" : "title"},
              cwd, rollout_path, git_branch, archived, archived_at, created_at, updated_at, source,
              ${columns.has("project_id") ? "project_id" : "NULL AS project_id"},
              ${columns.has("history_mode") ? "history_mode" : "NULL AS history_mode"},
              ${columns.has("originator") ? "originator" : "NULL AS originator"}
       FROM threads ORDER BY updated_at DESC, id`,
    );
    const sessions: CodexDesktopSession[] = [];
    for (const row of rows.iterate()) {
      if (
        typeof row.id !== "string" ||
        typeof row.cwd !== "string" ||
        typeof row.title !== "string" ||
        typeof row.rollout_path !== "string" ||
        typeof row.created_at !== "number" ||
        typeof row.updated_at !== "number"
      )
        continue;
      const id = row.id;
      const desktopAssignment = record(assignments[id]);
      const membershipHost = membershipHosts[id];
      const assigned =
        typeof row.project_id === "string"
          ? row.project_id
          : (membershipHost === undefined ||
                membershipHost === "local" ||
                membershipHost === "durable") &&
              typeof desktopAssignment.projectId === "string"
            ? desktopAssignment.projectId
            : null;
      if (assigned !== null && (aliases.get(assigned) ?? assigned) !== project.id) continue;
      if (assigned === null) {
        if (typeof desktopAssignment.projectId === "string") continue;
        if (
          projectless.has(id) ||
          // A T3 continuation can write into the same Codex home. Require an explicit
          // Desktop assignment before treating it as another source session.
          row.originator === "T3 Code" ||
          (typeof row.source === "string" && row.source.includes("subagent"))
        )
          continue;
        const knownRoot = matchingRoot(knownRoots, row.cwd);
        if (knownRoot !== null && !project.roots.includes(knownRoot)) continue;
      }
      const hintRoots = [
        ...new Set(
          hints.flatMap((hint) => {
            const value = hint[id];
            const root = typeof value === "string" ? matchingRoot(project.roots, value) : null;
            return root === null ? [] : [root];
          }),
        ),
      ];
      const workspaceRoot =
        matchingRoot(project.roots, row.cwd) ??
        (hintRoots.length === 1 ? hintRoots[0]! : null) ??
        (assigned !== null && project.roots.length === 1 ? project.roots[0]! : null);
      if (assigned === null && workspaceRoot === null) continue;
      sessions.push({
        id: row.id,
        title: row.title,
        cwd: row.cwd,
        workspaceRoot,
        membership: assigned === null ? "workspace" : "explicit",
        rolloutPath: row.rollout_path,
        paginated: row.history_mode === "paginated",
        createdAt: timestamp(row.created_at * 1000),
        updatedAt: timestamp(row.updated_at * 1000),
        archivedAt:
          row.archived === 1
            ? timestamp(
                (typeof row.archived_at === "number" ? row.archived_at : row.updated_at) * 1000,
              )
            : null,
        branch: typeof row.git_branch === "string" ? row.git_branch : null,
      });
    }
    return { ...project, sessions };
  });
  if (selected === undefined) {
    throw new Error("The Codex Desktop session index is unavailable.");
  }
  return selected;
}

export function readCodexDesktopPaginatedHistory(home: string, threadId: string, limit: number) {
  const databasePath = NodePath.join(home, "thread_history_1.sqlite");
  return readDatabase(databasePath, (database) => {
    const filter =
      "FROM thread_items WHERE thread_id = ? AND item_type IN ('userMessage', 'agentMessage')";
    const count = database.prepare(`SELECT COUNT(*) AS count ${filter}`).get(threadId)?.count;
    // Retain the initial prompt and the latest conversation for a continuation.
    const columns = `rollout_ordinal, created_at_ms, item_type,
      CASE WHEN length(CAST(item_json AS BLOB)) <= 131072 THEN item_json END AS item_json`;
    const first =
      limit > 0
        ? database
            .prepare(
              `SELECT ${columns} ${filter} AND item_type = 'userMessage' ORDER BY rollout_ordinal LIMIT 1`,
            )
            .get(threadId)
        : undefined;
    const newest = database
      .prepare(
        `SELECT ${columns} ${filter} AND (? IS NULL OR rollout_ordinal <> ?)
       ORDER BY rollout_ordinal DESC LIMIT ?`,
      )
      .all(
        threadId,
        first?.rollout_ordinal ?? null,
        first?.rollout_ordinal ?? null,
        Math.max(0, limit - (first ? 1 : 0)),
      );
    const rows = first === undefined ? newest : [first, ...newest];
    rows.sort((left, right) => Number(left.rollout_ordinal) - Number(right.rollout_ordinal));
    const messages: Array<{ role: "user" | "assistant"; text: string; createdAt: string }> = [];
    for (const row of rows) {
      if (typeof row.item_json !== "string" || typeof row.created_at_ms !== "number") continue;
      const item = record(JSON.parse(row.item_json));
      const role = row.item_type === "userMessage" ? "user" : "assistant";
      const text =
        role === "user" && Array.isArray(item.content)
          ? item.content
              .map((block) => record(block))
              .flatMap((block) =>
                block.type === "text" && typeof block.text === "string" ? [block.text] : [],
              )
              .join("\n")
          : role === "assistant" && typeof item.text === "string"
            ? item.text
            : "";
      if (text.trim() !== "")
        messages.push({ role, text, createdAt: timestamp(row.created_at_ms) });
    }
    return {
      databasePath,
      messages,
      omittedMessageCount: typeof count === "number" ? count - messages.length : 0,
    };
  });
}
