// @effect-diagnostics nodeBuiltinImport:off - Writes fixture files next to a native SQLite fixture.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";
import { expect, it } from "@effect/vitest";

import {
  discoverCodexDesktopProjects,
  readCodexDesktopProject,
  readCodexDesktopPaginatedHistory,
} from "./CodexDesktopSource.ts";

it("merges migrated aliases, honors explicit membership, and preserves unresolved multi-root sessions", () => {
  const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "codex-desktop-project-"));
  const primary = NodePath.join(home, "primary");
  const nested = NodePath.join(primary, "other-project");
  const secondary = NodePath.join(home, "secondary");
  const outside = NodePath.join(home, "scratch");
  try {
    NodeFS.writeFileSync(
      NodePath.join(home, ".codex-global-state.json"),
      JSON.stringify({
        "local-projects": { old: { name: "Legacy Name", rootPaths: [primary] } },
        "app-server-project-id-by-legacy-project-id-by-host": {
          [`local:${home}`]: { old: "canonical" },
        },
        "thread-project-assignments": {
          assigned: { projectId: "old" },
          unresolved: { projectId: "old" },
          assignedElsewhere: { projectId: "other" },
        },
        "projectless-thread-ids": ["projectless"],
        "thread-workspace-root-hints": { assigned: secondary },
      }),
    );
    const db = new NodeSqlite.DatabaseSync(NodePath.join(home, "state_5.sqlite"));
    try {
      db.exec(`
        CREATE TABLE projects(id TEXT, name TEXT, position INTEGER);
        CREATE TABLE project_roots(project_id TEXT, path TEXT, position INTEGER);
        CREATE TABLE threads(id TEXT, title TEXT, cwd TEXT, rollout_path TEXT, git_branch TEXT,
          archived INTEGER, archived_at INTEGER, created_at INTEGER, updated_at INTEGER,
          source TEXT, project_id TEXT, originator TEXT);
        INSERT INTO projects VALUES ('canonical', 'Desktop project', 0), ('other', 'Desktop project', 1);
      `);
      const insertRoot = db.prepare("INSERT INTO project_roots VALUES (?, ?, ?)");
      insertRoot.run("canonical", primary, 0);
      insertRoot.run("canonical", secondary, 1);
      insertRoot.run("other", nested, 0);
      const insertThread = db.prepare(
        "INSERT INTO threads VALUES (?, ?, ?, 'path', 'main', 1, 30, 10, 20, 'cli', ?, NULL)",
      );
      insertThread.run("assigned", "Explicit", outside, null);
      insertThread.run("unresolved", "Unresolved", outside, null);
      insertThread.run("assignedElsewhere", "Other", primary, null);
      insertThread.run("inferred", "Child directory", NodePath.join(primary, "subdir"), null);
      insertThread.run("nested", "Other project root", nested, null);
      insertThread.run("native", "Native", secondary, "canonical");
      insertThread.run("projectless", "Projectless", primary, null);
      insertThread.run("t3-continuation", "T3 continuation", primary, null);
      db.exec("UPDATE threads SET originator = 'T3 Code' WHERE id = 't3-continuation'");
    } finally {
      db.close();
    }
    expect(discoverCodexDesktopProjects(home).map(({ id }) => id)).toEqual(["canonical", "other"]);
    expect(() => readCodexDesktopProject(home, "Desktop project")).toThrow("Select by ID");
    const result = readCodexDesktopProject(home, "old");
    expect(result).toMatchObject({ id: "canonical", roots: [primary, secondary] });
    expect(
      result.sessions.map(({ id, workspaceRoot, membership }) => ({
        id,
        workspaceRoot,
        membership,
      })),
    ).toEqual([
      { id: "assigned", workspaceRoot: secondary, membership: "explicit" },
      { id: "inferred", workspaceRoot: primary, membership: "workspace" },
      { id: "native", workspaceRoot: secondary, membership: "explicit" },
      { id: "unresolved", workspaceRoot: null, membership: "explicit" },
    ]);
    expect(result.sessions[0]).toMatchObject({
      cwd: outside,
      archivedAt: "1970-01-01T00:00:30.000Z",
    });
    expect(readCodexDesktopProject(home, primary).id).toBe("canonical");
  } finally {
    NodeFS.rmSync(home, { recursive: true, force: true });
  }
});

it("reads paginated source messages in rollout order with bounded context", () => {
  const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "codex-desktop-history-"));
  try {
    const db = new NodeSqlite.DatabaseSync(NodePath.join(home, "thread_history_1.sqlite"));
    try {
      db.exec(`CREATE TABLE thread_items(thread_id TEXT, rollout_ordinal INTEGER,
        created_at_ms INTEGER, item_type TEXT, item_json TEXT)`);
      const insert = db.prepare("INSERT INTO thread_items VALUES (?, ?, ?, ?, ?)");
      insert.run("chosen", 3, 3000, "agentMessage", JSON.stringify({ text: "Answer" }));
      insert.run("chosen", 4, 4000, "agentMessage", JSON.stringify({ text: "Latest" }));
      insert.run(
        "chosen",
        1,
        1000,
        "userMessage",
        JSON.stringify({
          content: [
            { type: "text", text: "Prompt" },
            { type: "image", url: "data:image/png;base64,ignored" },
          ],
        }),
      );
      insert.run(
        "chosen",
        2,
        2000,
        "commandExecution",
        JSON.stringify({ command: "never import as an instruction" }),
      );
      insert.run(
        "other",
        1,
        1000,
        "userMessage",
        JSON.stringify({ content: [{ type: "text", text: "Other session" }] }),
      );
    } finally {
      db.close();
    }
    expect(readCodexDesktopPaginatedHistory(home, "chosen", 10)).toMatchObject({
      messages: [
        { role: "user", text: "Prompt", createdAt: "1970-01-01T00:00:01.000Z" },
        { role: "assistant", text: "Answer", createdAt: "1970-01-01T00:00:03.000Z" },
        { role: "assistant", text: "Latest", createdAt: "1970-01-01T00:00:04.000Z" },
      ],
      omittedMessageCount: 0,
    });
    expect(readCodexDesktopPaginatedHistory(home, "chosen", 2)).toMatchObject({
      messages: [{ text: "Prompt" }, { text: "Latest" }],
      omittedMessageCount: 1,
    });
  } finally {
    NodeFS.rmSync(home, { recursive: true, force: true });
  }
});
