// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalTimers:off
// Launches a packaged desktop app against a seeded T3 home, opens a thread, and checks its
// messages render. Release jobs run it so a build whose backend or bundle cannot start fails
// before it is published.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";
import * as NodeSqlite from "node:sqlite";
import * as NodeUtil from "node:util";
import { chromium, type Browser } from "playwright-core";

// A snapshot from an older build on purpose: the packaged server must migrate it forward, as it
// does for every upgrading user. It holds one project and two threads, nothing else.
const FIXTURE_DB = NodePath.join(import.meta.dirname, "fixtures/desktop-launch/statev2.sqlite");
const THREAD_TITLE = "Release launch check";
const THREAD_MESSAGE = "The release opens and shows this thread.";
const STEP_TIMEOUT_MS = 60_000;

const { values } = NodeUtil.parseArgs({
  options: {
    executable: { type: "string" },
    // An unpackaged app directory for a plain Electron executable, as PR CI runs it.
    app: { type: "string" },
    "artifacts-dir": { type: "string" },
  },
});
const executable = values.executable;
if (!executable)
  throw new Error(
    "Usage: smoke-desktop-app.ts --executable <app> [--app <dir>] [--artifacts-dir <dir>]",
  );
const artifactsDir = NodePath.resolve(values["artifacts-dir"] ?? "desktop-launch-check");

const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-desktop-launch-"));
const t3Home = NodePath.join(home, "t3");
NodeFS.mkdirSync(NodePath.join(t3Home, "userdata"), { recursive: true });
NodeFS.copyFileSync(FIXTURE_DB, NodePath.join(t3Home, "userdata/statev2.sqlite"));

// Add an unread completion to the copied fixture. The original thread still
// exercises the old-state migration and message rendering checks below.
const secondThreadId = "launch-check-other";
const secondThreadTitle = "Second thread";
const completedAt = "2026-10-27T11:00:00.000Z";
const runId = "launch-check-unread-run";
{
  using db = new NodeSqlite.DatabaseSync(NodePath.join(t3Home, "userdata/statev2.sqlite"));
  db.prepare(
    "UPDATE orchestration_v2_projection_threads SET payload_json = json_set(payload_json, '$.pinnedAt', ?) WHERE thread_id = 'launch-check-thread'",
  ).run("2026-10-27T10:00:00.000Z");
  const secondProjectId = "launch-check-second-project";
  db.prepare(
    `INSERT INTO projection_projects (project_id, title, workspace_root, scripts_json, created_at, updated_at)
      VALUES (?, 'Second project', ?, '[]', ?, ?)`,
  ).run(secondProjectId, NodePath.join(home, "second-project"), completedAt, completedAt);
  db.prepare(
    `UPDATE orchestration_v2_projection_threads SET project_id = ?, updated_at = ?,
      payload_json = json_set(payload_json, '$.projectId', ?, '$.lastVisitedAt', ?, '$.updatedAt', ?)
      WHERE thread_id = ?`,
  ).run(
    secondProjectId,
    completedAt,
    secondProjectId,
    "2026-10-27T10:30:00.000Z",
    completedAt,
    secondThreadId,
  );
  db.prepare(
    `INSERT INTO orchestration_v2_projection_runs
      (run_id, thread_id, ordinal, provider, status, requested_at, completed_at, payload_json, provider_instance_id)
      VALUES (?, ?, 1, 'codex', 'completed', ?, ?, ?, 'codex')`,
  ).run(
    runId,
    secondThreadId,
    completedAt,
    completedAt,
    JSON.stringify({
      id: runId,
      threadId: secondThreadId,
      ordinal: 1,
      providerInstanceId: "codex",
      modelSelection: { instanceId: "codex", model: "gpt-5.4" },
      providerThreadId: null,
      userMessageId: "launch-check-unread-message",
      rootNodeId: null,
      activeAttemptId: null,
      status: "completed",
      requestedAt: completedAt,
      startedAt: completedAt,
      completedAt,
      checkpointId: null,
      contextHandoffId: null,
    }),
  );
}

// Packaged builds turn off Electron's Node inspector fuse, so Playwright's `_electron.launch`
// (which attaches through `--inspect`) never connects. Chromium's DevTools port still works.
const waitForDevToolsEndpoint = (child: NodeChildProcess.ChildProcess) =>
  new Promise<string>((resolve, reject) => {
    let output = "";
    const onData = (chunk: Buffer) => {
      process.stderr.write(chunk);
      output += chunk.toString();
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(output);
      if (match?.[1]) {
        clearTimeout(timer);
        child.off("exit", onExit);
        resolve(match[1]);
      }
    };
    const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
      clearTimeout(timer);
      reject(new Error(`The app exited (code ${code}, signal ${signal}) before DevTools opened.`));
    };
    const timer = setTimeout(() => {
      child.off("exit", onExit);
      reject(new Error(`DevTools did not open within ${STEP_TIMEOUT_MS}ms.`));
    }, STEP_TIMEOUT_MS);
    child.stderr?.on("data", onData);
    child.once("exit", onExit);
  });

let step = "launching the app";
let child: NodeChildProcess.ChildProcess | undefined;
let browser: Browser | undefined;
// oxlint-disable-next-line t3code/no-global-process-runtime -- Standalone smoke runner selects host profile isolation.
const isolateMacProfile = values.app !== undefined && NodeOS.platform() === "darwin";
try {
  const childEnvironment = { ...process.env };
  delete childEnvironment.ELECTRON_RUN_AS_NODE;
  child = NodeChildProcess.spawn(
    executable,
    [
      ...(values.app ? [NodePath.resolve(values.app)] : []),
      // Linux CI runners do not allow the Chromium sandbox's user namespaces.
      "--no-sandbox",
      "--remote-debugging-port=0",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1, EXCLUDE [::1]",
      ...(isolateMacProfile ? ["--use-mock-keychain"] : []),
    ],
    {
      stdio: ["ignore", "inherit", "pipe"],
      // Use a disposable Chromium profile for local unpackaged macOS runs.
      // Packaged release checks use the CI runner's profile and login keychain.
      env: {
        ...childEnvironment,
        ...(isolateMacProfile ? { HOME: home } : {}),
        XDG_CONFIG_HOME: NodePath.join(home, ".config"),
        XDG_DATA_HOME: NodePath.join(home, ".local/share"),
        T3CODE_HOME: t3Home,
        T3CODE_TELEMETRY_ENABLED: "false",
        T3CODE_DISABLE_AUTO_UPDATE: "true",
      },
    },
  );
  const endpoint = await waitForDevToolsEndpoint(child);
  browser = await chromium.connectOverCDP(endpoint, { timeout: STEP_TIMEOUT_MS });
  // A backend that never starts leaves no window, or only the "could not start" window, so the
  // thread wait below fails either way and its screenshot shows the startup error.
  step = "waiting for the first window";
  const context = browser.contexts()[0];
  if (!context) throw new Error("The app exposed no browser context over DevTools.");
  const page =
    context.pages()[0] ?? (await context.waitForEvent("page", { timeout: STEP_TIMEOUT_MS }));
  page.setDefaultTimeout(10_000);
  try {
    step = `finding "${THREAD_TITLE}" in the sidebar`;
    const thread = page.locator("li[data-thread-item]", { hasText: THREAD_TITLE });
    await thread.waitFor({ timeout: STEP_TIMEOUT_MS });
    step = "opening the thread";
    await thread.click();
    await page.getByText(THREAD_MESSAGE).waitFor({ timeout: STEP_TIMEOUT_MS });
    step = "checking Most recent and Unread only";
    const view = page.getByRole("button", { name: /^Thread view/ });
    const rows = page.locator("li[data-thread-item]");
    await rows.first().filter({ hasText: THREAD_TITLE }).waitFor();
    await view.click();
    await page.getByRole("menuitemcheckbox", { name: "Most recent" }).click();
    await rows.first().filter({ hasText: secondThreadTitle }).waitFor();
    if (!(await thread.isVisible())) throw new Error("Most recent hid the older thread.");

    const unread = page.getByRole("menuitemcheckbox", { name: "Unread only" });
    if (!(await unread.isVisible())) await view.click();
    await unread.click();
    await thread.waitFor({ state: "hidden" });
    const unreadThread = rows.filter({ hasText: secondThreadTitle });
    await unreadThread.waitFor();

    if (await unread.isVisible()) await page.keyboard.press("Escape");
    step = "applying both filters within a single project";
    const projects = page.getByLabel(/^Projects/);
    await projects.click();
    await page.getByRole("combobox", { name: "Search projects" }).fill("Launch Check");
    await page.getByRole("option", { name: "Launch Check" }).click();
    await page.getByText("No unread threads").waitFor();
    await projects.click();
    await page.getByRole("combobox", { name: "Search projects" }).fill("Second project");
    await page.getByRole("option", { name: "Second project" }).click();
    await unreadThread.waitFor();

    step = "restoring both view preferences after reloading";
    await page.reload();
    await unreadThread.waitFor();
    await view.click();
    for (const name of ["Most recent", "Unread only"]) {
      await page.getByRole("menuitemcheckbox", { name, checked: true }).waitFor();
    }
    NodeFS.mkdirSync(artifactsDir, { recursive: true });
    await page.screenshot({ path: NodePath.join(artifactsDir, "sidebar-filters.png") });

    await page.keyboard.press("Escape");
    await unread.waitFor({ state: "hidden" });
    step = "marking the unread thread read by opening it";
    await unreadThread.locator("[data-sidebar-row]").press("Enter");
    await page.waitForURL("**/launch-check-other");
    await page.getByText("No unread threads").waitFor();
  } catch (error) {
    NodeFS.mkdirSync(artifactsDir, { recursive: true });
    await page
      .screenshot({ path: NodePath.join(artifactsDir, "window.png"), timeout: 10_000 })
      .catch(() => {});
    throw error;
  }
  console.log(
    "Desktop launch check passed: the app opened the seeded thread and both sidebar filters passed.",
  );
} catch (error) {
  console.error(`Desktop launch check failed while ${step}.`);
  NodeFS.mkdirSync(artifactsDir, { recursive: true });
  console.error(error instanceof Error ? error.message : error);
  const logs = NodePath.join(t3Home, "userdata/logs");
  if (NodeFS.existsSync(logs)) {
    NodeFS.cpSync(logs, NodePath.join(artifactsDir, "logs"), { recursive: true });
    const serverLog = NodePath.join(logs, "server-child.log");
    if (NodeFS.existsSync(serverLog)) {
      console.error("\nLast backend output (server-child.log):");
      console.error(NodeFS.readFileSync(serverLog, "utf8").split("\n").slice(-20).join("\n"));
    }
  }
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  if (child && child.exitCode === null && child.signalCode === null) {
    // Let the app quit cleanly, but a hung app never does; kill it so the job does not wait.
    const exited = new Promise((resolve) => child?.once("exit", resolve));
    child.kill("SIGTERM");
    await Promise.race([exited, NodeTimersPromises.setTimeout(10_000, undefined, { ref: false })]);
    child.kill("SIGKILL");
  }
  NodeFS.rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
