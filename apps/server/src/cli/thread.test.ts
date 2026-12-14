import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { AuthSessionId, ProjectId, RunId, ThreadId } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NetService from "@t3tools/shared/Net";
import * as ConfigProvider from "effect/ConfigProvider";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import * as Stdio from "effect/Stdio";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as TestConsole from "effect/testing/TestConsole";
import { CliError, Command } from "effect/cli";
import { vi } from "vite-plus/test";

import { DEFAULT_PORT } from "../config.ts";
import * as McpBridge from "../mcp/AcpMcpStdioBridge.ts";
import {
  makePersistedServerRuntimeState,
  persistServerRuntimeState,
} from "../serverRuntimeState.ts";
import {
  launchModelSelection,
  readLatestMessages,
  resolveProject,
  threadCommand,
  type ThreadTools,
  titleFromMessage,
  waitForRun,
} from "./thread.ts";

const clientSessions = vi.hoisted(() => ({ issue: vi.fn(), revoke: vi.fn() }));

vi.mock("../auth/EnvironmentAuth.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../auth/EnvironmentAuth.ts")>();
  return {
    ...actual,
    layerRuntime: Layer.mock(actual.EnvironmentAuth)({
      issueMcpClientSession: (input) => {
        clientSessions.issue(input);
        return Effect.map(DateTime.now, (expiresAt) => ({
          sessionId: AuthSessionId.make("test-session"),
          token: "synthetic-token",
          expiresAt,
        }));
      },
      revokeSession: (sessionId) => {
        clientSessions.revoke(sessionId);
        return Effect.succeed(true);
      },
    }),
  };
});

const threadId = ThreadId.make("thread-1");
const runId = RunId.make("run-1");

const threadCliLayer = Layer.mergeAll(
  NodeServices.layer,
  NodeCrypto.layer,
  NetService.layer,
  ConfigProvider.layer(ConfigProvider.fromEnv({ env: { T3CODE_PORT: String(DEFAULT_PORT) } })),
);

const threadCliBaseDir = Effect.gen(function* () {
  clientSessions.issue.mockClear();
  clientSessions.revoke.mockClear();
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-thread-cli-" });
  yield* persistServerRuntimeState({
    path: path.join(baseDir, "userdata", "server-runtime.json"),
    state: yield* makePersistedServerRuntimeState({
      config: { host: "127.0.0.1", devUrl: undefined },
      port: DEFAULT_PORT,
    }),
  });
  return baseDir;
});

const admissionFlags = [
  "--expected-project",
  "project-1",
  "--expected-provider",
  "codex",
  "--expected-model",
  "test-model",
  "--max-outstanding",
  "1",
  "--client-request-id",
  "attempt-1",
];
const probe = "Read-only probe\nPreserve this line.\n";
const runAdmission = (baseDir: string, flags: ReadonlyArray<string>) =>
  Command.runWith(threadCommand, { version: "0.0.0" })([
    "send-if-admitted",
    "--json",
    "--base-dir",
    baseDir,
    ...flags,
    threadId,
    "-",
  ]).pipe(Effect.provide(Stdio.layerTest({ stdin: Stream.make(new TextEncoder().encode(probe)) })));
const admitted = {
  threadId,
  messageId: "message-1",
  runId,
  status: "running",
  delivery: "started",
};
const refused = { admitted: false, threadId, reason: "destination_busy" };

it.effect("send-if-admitted binds linked requests to the peer and prints the exact decision", () =>
  Effect.gen(function* () {
    const baseDir = yield* threadCliBaseDir;
    const calls: Array<readonly [string, Readonly<Record<string, unknown>>]> = [];
    const environmentId = "env-1";
    const decisions = [
      { result: admitted, flags: [] },
      { result: refused, flags: [] },
      { result: { ...admitted, environmentId }, flags: ["--expected-environment", environmentId] },
      { result: { ...refused, environmentId }, flags: ["--expected-environment", environmentId] },
      {
        result: { ...admitted, environmentId, status: "queued", delivery: "queued" },
        flags: ["--environment-id", environmentId],
      },
      { result: { ...refused, environmentId }, flags: ["--environment-id", environmentId] },
      {
        result: { ...admitted, environmentId, status: "completed" },
        flags: ["--environment-id", environmentId, "--expected-environment", environmentId],
      },
    ];
    using _session = vi.spyOn(McpBridge, "mcpToolSession").mockReturnValue(
      Effect.succeed({
        call: (tool, args) => {
          calls.push([tool, args]);
          return Effect.succeed({ structuredContent: decisions[calls.length - 1]?.result });
        },
      }),
    );
    for (const { result, flags } of decisions) {
      const linked = flags.some((flag) => flag === "--environment-id");
      const pinned = "environmentId" in result;
      yield* runAdmission(baseDir, [...admissionFlags, ...flags]);
      assert.deepStrictEqual(clientSessions.issue.mock.lastCall, [
        {
          label: "t3-thread-cli",
          access: "full-access",
          peerLink: false,
          admissionCli: true,
          client: { deviceType: "bot" },
        },
      ]);
      assert.deepStrictEqual(JSON.parse(String((yield* TestConsole.logLines).at(-1))), result);
      assert.deepStrictEqual(calls.at(-1), [
        "t3_thread_send_if_admitted",
        {
          ...(linked ? { environmentId } : {}),
          threadId,
          message: probe,
          clientRequestId: "attempt-1",
          admission: {
            ...(pinned ? { expectedEnvironmentId: environmentId } : {}),
            expectedProjectId: "project-1",
            expectedProviderInstanceId: "codex",
            expectedModel: "test-model",
            maxOutstanding: 1,
          },
        },
      ]);
    }
    assert.strictEqual(calls.length, decisions.length);
    assert.strictEqual(clientSessions.issue.mock.calls.length, decisions.length);
    assert.strictEqual(clientSessions.revoke.mock.calls.length, decisions.length);
  }).pipe(Effect.scoped, Effect.provide(threadCliLayer)),
);

it.effect("send-if-admitted reports an existing run without claiming a new send", () =>
  Effect.gen(function* () {
    const baseDir = yield* threadCliBaseDir;
    const calls: string[] = [];
    using _session = vi.spyOn(McpBridge, "mcpToolSession").mockReturnValue(
      Effect.succeed({
        call: (tool, args) => {
          calls.push(tool);
          assert.strictEqual(args.environmentId, "env-1");
          assert.strictEqual(args.clientRequestId, "attempt-1");
          assert.strictEqual(args.message, "Read-only probe");
          return Effect.succeed({
            structuredContent: { ...admitted, environmentId: "env-1", status: "completed" },
          });
        },
      }),
    );
    yield* Command.runWith(threadCommand, { version: "0.0.0" })([
      "send-if-admitted",
      threadId,
      "Read-only probe",
      "--environment-id",
      "env-1",
      ...admissionFlags,
      "--base-dir",
      baseDir,
    ]);
    assert.deepStrictEqual(yield* TestConsole.logLines, ["Run run-1 (completed)."]);
    assert.deepStrictEqual(calls, ["t3_thread_send_if_admitted"]);
  }).pipe(Effect.scoped, Effect.provide(threadCliLayer)),
);

it.effect("send-if-admitted never falls back when the tool or destination is unverified", () =>
  Effect.gen(function* () {
    const baseDir = yield* threadCliBaseDir;
    const calls: string[] = [];
    const linkedFlags = [...admissionFlags, "--environment-id", "env-1"];
    const pinnedFlags = [...admissionFlags, "--expected-environment", "env-1"];
    const invalidLinked = [
      admitted,
      refused,
      { ...admitted, environmentId: "another" },
      { ...refused, environmentId: "another" },
      { ...admitted, environmentId: "env-1", threadId: "other" },
      { ...refused, environmentId: "env-1", threadId: "other" },
      { ...admitted, environmentId: "env-1", status: "idle" },
      { ...admitted, ...refused, environmentId: "env-1" },
      { ...refused, environmentId: "env-1", runId },
      { ...admitted, environmentId: "env-1", delivery: "steered" },
      { ...admitted, environmentId: "env-1", delivery: "restarted" },
    ];
    const invalid = [
      ...invalidLinked.map((receipt) => ({ flags: linkedFlags, receipt })),
      { flags: pinnedFlags, receipt: admitted },
      { flags: pinnedFlags, receipt: refused },
      { flags: pinnedFlags, receipt: { ...admitted, environmentId: "another" } },
      { flags: pinnedFlags, receipt: { ...refused, environmentId: "another" } },
      { flags: admissionFlags, receipt: { ...admitted, environmentId: "unexpected" } },
      { flags: admissionFlags, receipt: { ...refused, environmentId: "unexpected" } },
    ];
    using _session = vi.spyOn(McpBridge, "mcpToolSession").mockReturnValue(
      Effect.succeed({
        call: (tool) => {
          calls.push(tool);
          const result = invalid[calls.length - 1];
          if (result) return Effect.succeed({ structuredContent: result.receipt });
          const message = "Tool 't3_thread_send_if_admitted' not found";
          return Effect.fail(new McpBridge.AcpMcpBridgeError({ message }));
        },
      }),
    );
    for (const { flags, receipt } of invalid) {
      const outcome = yield* runAdmission(baseDir, flags).pipe(
        Effect.match({ onFailure: (error) => error._tag, onSuccess: () => "unexpected success" }),
      );
      assert.strictEqual(outcome, "ThreadToolFailedError", JSON.stringify(receipt));
    }
    const missing = yield* runAdmission(baseDir, linkedFlags).pipe(Effect.flip);
    assert.strictEqual(missing._tag, "ThreadServerUnreachableError");
    assert.strictEqual(calls.length, invalid.length + 1);
    assert.strictEqual(clientSessions.revoke.mock.calls.length, calls.length);
    assert.isTrue(calls.every((tool) => tool === "t3_thread_send_if_admitted"));
    assert.deepStrictEqual(yield* TestConsole.logLines, []);
  }).pipe(Effect.scoped, Effect.provide(threadCliLayer)),
);

it.effect("send-if-admitted validates the required flags and capacity before connecting", () =>
  Effect.gen(function* () {
    const baseDir = yield* threadCliBaseDir;
    using session = vi
      .spyOn(McpBridge, "mcpToolSession")
      .mockReturnValue(Effect.die("no session should open"));
    for (const flags of [
      admissionFlags.slice(0, -2),
      admissionFlags.slice(2),
      admissionFlags.map((flag) => (flag === "1" ? "0" : flag)),
      [...admissionFlags, "--environment-id", " "],
      [...admissionFlags, "--expected-environment", " "],
      [...admissionFlags, "--expected-environment", "env-1", "--expected-environment", "env-2"],
      [...admissionFlags, "--environment-id", "env-1", "--environment-id", "env-2"],
      [...admissionFlags, "--expected-model", "override"],
      [...admissionFlags, "--max-outstanding", "2"],
    ]) {
      const error = yield* runAdmission(baseDir, flags).pipe(Effect.flip);
      assert.isTrue(CliError.isCliError(error));
    }
    const conflict = yield* runAdmission(baseDir, [
      ...admissionFlags,
      "--expected-environment",
      "local",
      "--environment-id",
      "peer",
    ]).pipe(Effect.flip);
    assert.strictEqual(conflict._tag, "ThreadUsageError");
    assert.strictEqual(session.mock.calls.length, 0);
    assert.strictEqual(clientSessions.issue.mock.calls.length, 0);
  }).pipe(Effect.scoped, Effect.provide(threadCliLayer)),
);

it.effect(
  "start resolves home-relative project paths while preserving ids and relative paths",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs
        .makeTempDirectoryScoped({ prefix: "t3-thread-project-path-" })
        .pipe(Effect.flatMap((directory) => fs.realPath(directory)));
      const home = path.join(root, "home");
      const cwd = path.join(root, "current");
      const workspaceRoot = path.join(home, "My Project");
      const nestedRoot = path.join(workspaceRoot, "nested");
      const baseDir = path.join(root, "state");
      yield* fs.makeDirectory(nestedRoot, { recursive: true });
      yield* fs.makeDirectory(cwd);
      const projects = [
        { id: ProjectId.make("current-project"), title: "Current", workspaceRoot: cwd },
        { id: ProjectId.make("home-project"), title: "Home", workspaceRoot: home },
        { id: ProjectId.make("intended-project"), title: "Intended", workspaceRoot },
        { id: ProjectId.make("nested-project"), title: "Nested", workspaceRoot: nestedRoot },
        { id: ProjectId.make("~/literal-id"), title: "Exact id", workspaceRoot: cwd },
      ];
      yield* persistServerRuntimeState({
        path: path.join(baseDir, "userdata", "server-runtime.json"),
        state: yield* makePersistedServerRuntimeState({
          config: { host: "127.0.0.1", devUrl: undefined },
          port: DEFAULT_PORT,
        }),
      });
      using _session = vi.spyOn(McpBridge, "mcpToolSession").mockReturnValue(
        Effect.succeed({
          call: (tool, args) => {
            switch (tool) {
              case "t3_project_list":
                return Effect.succeed({ structuredContent: { projects, nextCursor: null } });
              case "t3_thread_launch":
                return Effect.succeed({
                  structuredContent: { threadId, projectId: args.projectId, runId: null },
                });
              default:
                return Effect.die(`unexpected ${tool} call`);
            }
          },
        }),
      );

      for (const [identifier, expectedProjectId] of [
        ["intended-project", "intended-project"],
        ["~/literal-id", "~/literal-id"],
        [workspaceRoot, "intended-project"],
        [path.relative(cwd, workspaceRoot), "intended-project"],
        [".", "current-project"],
        ["~/My Project", "intended-project"],
        ["~", "home-project"],
        ["~/My Project/nested", "nested-project"],
        ["~/My Project/missing", "intended-project"],
      ] as const) {
        yield* Command.runWith(threadCommand, { version: "0.0.0" })([
          "start",
          identifier,
          "Inspect this project",
          "--json",
          "--base-dir",
          baseDir,
        ]).pipe(
          Effect.provideService(HostProcess.HomeDirectory, home),
          Effect.provideService(HostProcess.WorkingDirectory, cwd),
        );
        assert.strictEqual(
          (yield* TestConsole.logLines).at(-1),
          JSON.stringify({ threadId, projectId: expectedProjectId, runId: null }),
          identifier,
        );
      }
    }).pipe(Effect.scoped, Effect.provide(threadCliLayer)),
);

it.effect("does not sign in to whatever took over a dead server's port", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-thread-dead-server-" });
    const state = yield* makePersistedServerRuntimeState({
      config: { host: "127.0.0.1", devUrl: undefined },
      port: DEFAULT_PORT,
    });
    yield* persistServerRuntimeState({
      path: path.join(baseDir, "userdata", "server-runtime.json"),
      // Above Linux's PID ceiling, as in pair.test.ts: no process can hold it.
      state: { ...state, pid: 4_194_305 },
    });
    using session = vi
      .spyOn(McpBridge, "mcpToolSession")
      .mockReturnValue(Effect.die("no session should open"));

    const error = yield* Command.runWith(threadCommand, { version: "0.0.0" })([
      "list",
      "--base-dir",
      baseDir,
    ]).pipe(Effect.flip);

    assert.strictEqual(error._tag, "ThreadServerNotRunningError");
    assert.strictEqual(session.mock.calls.length, 0);
  }).pipe(Effect.scoped, Effect.provide(threadCliLayer)),
);

/** Answers each tool call with the next scripted response for that tool. */
const scriptedTools = (script: Record<string, Array<unknown>>) => {
  const calls: Array<{ readonly tool: string; readonly args: unknown }> = [];
  const call = ((tool: string, args: unknown) => {
    calls.push({ tool, args });
    const next = script[tool]?.shift();
    return next === undefined ? Effect.die(`unscripted ${tool} call`) : Effect.succeed(next);
  }) as ThreadTools["call"];
  return { tools: { call } satisfies ThreadTools, calls };
};

it.effect("--wait follows the sent run to its continuation's terminal status", () =>
  Effect.gen(function* () {
    const continuation = RunId.make("run-2");
    const { tools, calls } = scriptedTools({
      t3_thread_wait: [
        { threadId, runId, status: "running", timedOut: true },
        { threadId, runId: continuation, status: "failed", timedOut: false },
      ],
      t3_thread_read: [{ thread: { pendingRequestCount: 0 } }],
    });

    const outcome = yield* waitForRun(tools, threadId, runId);

    assert.deepStrictEqual(outcome, { type: "ended", runId: continuation, status: "failed" });
    assert.deepStrictEqual(
      calls.filter((entry) => entry.tool === "t3_thread_wait").map((entry) => entry.args),
      [
        { threadId, runId, timeoutMs: 15_000 },
        { threadId, runId, timeoutMs: 15_000 },
      ],
    );
  }),
);

/** The reads that ask whether a run after `runId` holds a message someone sent. */
const laterRunReads = (
  laterRun: RunId,
  items: ReadonlyArray<{ readonly runId: RunId; readonly type: string }>,
) => [
  {
    recentRuns: [
      { runId, ordinal: 1 },
      { runId: laterRun, ordinal: 2 },
    ],
  },
  { thread: {}, items, nextPosition: null, hasMore: false },
];

it.effect("--wait lasts until background work the agent waits on wakes it and that run ends", () =>
  Effect.gen(function* () {
    const wakeRun = RunId.make("run-2");
    const { tools, calls } = scriptedTools({
      t3_thread_wait: [
        { threadId, runId, status: "completed", timedOut: false },
        {
          threadId,
          runId,
          status: "completed",
          timedOut: false,
          resultRun: { runId: wakeRun, status: "completed" },
        },
      ],
      // The wake run starts from a notification, which the messages view leaves out.
      t3_thread_read: laterRunReads(wakeRun, []),
    });

    const outcome = yield* waitForRun(tools, threadId, runId, true);

    assert.deepStrictEqual(
      calls.filter((entry) => entry.tool === "t3_thread_wait").map((entry) => entry.args),
      [
        { threadId, runId, timeoutMs: 15_000 },
        { threadId, runId, timeoutMs: 15_000, untilDelegatedWorkSettled: true },
      ],
    );
    assert.deepStrictEqual(outcome, { type: "ended", runId: wakeRun, status: "completed" });
  }),
);

it.effect(
  "--wait waits out the moment between background work ending and its wake run starting",
  () =>
    Effect.gen(function* () {
      const wakeRun = RunId.make("run-2");
      const ownOnly = { recentRuns: [{ runId, ordinal: 1, status: "completed" }] };
      const withWake = (status: string) => [
        {
          recentRuns: [
            { runId, ordinal: 1, status: "completed" },
            { runId: wakeRun, ordinal: 2, status },
          ],
        },
        { thread: {}, items: [], nextPosition: null, hasMore: false },
      ];
      const { tools } = scriptedTools({
        t3_thread_wait: [
          { threadId, runId, status: "completed", timedOut: false },
          { threadId, runId, status: "completed", timedOut: true },
          // The work ended, and the run it wakes is not recorded yet.
          {
            threadId,
            runId,
            status: "completed",
            timedOut: false,
            resultRun: { runId, status: "completed" },
          },
          {
            threadId,
            runId,
            status: "completed",
            timedOut: false,
            resultRun: { runId: wakeRun, status: "completed" },
          },
        ],
        t3_thread_read: [
          ownOnly,
          { thread: { pendingRequestCount: 0 } },
          ownOnly,
          ...withWake("running"),
          ...withWake("completed"),
        ],
      });

      const fiber = yield* Effect.forkChild(waitForRun(tools, threadId, runId, true));
      yield* TestClock.adjust("500 millis");

      assert.deepStrictEqual(yield* Fiber.join(fiber), {
        type: "ended",
        runId: wakeRun,
        status: "completed",
      });
    }),
);

it.effect(
  "--wait keeps its own run's result when another client's later run settles the thread",
  () =>
    Effect.gen(function* () {
      const sentRun = RunId.make("run-2");
      const { tools } = scriptedTools({
        t3_thread_wait: [
          { threadId, runId, status: "completed", timedOut: false },
          {
            threadId,
            runId,
            status: "completed",
            timedOut: false,
            resultRun: { runId: sentRun, status: "failed" },
          },
        ],
        t3_thread_read: laterRunReads(sentRun, [{ runId: sentRun, type: "user_message" }]),
      });

      assert.deepStrictEqual(yield* waitForRun(tools, threadId, runId, true), {
        type: "ended",
        runId,
        status: "completed",
      });
    }),
);

it.effect("--wait stops when the thread waits for an answer instead of polling forever", () =>
  Effect.gen(function* () {
    const { tools } = scriptedTools({
      t3_thread_wait: [
        { threadId, runId, status: "queued", timedOut: true },
        { threadId, runId, status: "queued", timedOut: true },
      ],
      t3_thread_read: [{ thread: { pendingRequestCount: 1 } }],
    });

    assert.deepStrictEqual(yield* waitForRun(tools, threadId, runId), { type: "needs_input" });
  }),
);

it.effect("--wait reports its run's result when a later run is the one waiting", () =>
  Effect.gen(function* () {
    const { tools } = scriptedTools({
      t3_thread_wait: [
        { threadId, runId, status: "running", timedOut: true },
        { threadId, runId, status: "completed", timedOut: false },
      ],
      t3_thread_read: [{ thread: { pendingRequestCount: 1 } }],
    });

    assert.deepStrictEqual(yield* waitForRun(tools, threadId, runId), {
      type: "ended",
      runId,
      status: "completed",
    });
  }),
);

it.effect("start sends each --option as a typed model option", () =>
  Effect.gen(function* () {
    const selection = yield* launchModelSelection({
      provider: Option.some("codex"),
      model: Option.some("gpt-6.1-sol"),
      option: ["reasoningEffort=high", " fastMode = false ", "note=a=b"],
    });

    assert.deepStrictEqual(selection, {
      instanceId: "codex",
      model: "gpt-6.1-sol",
      options: [
        { id: "reasoningEffort", value: "high" },
        { id: "fastMode", value: false },
        { id: "note", value: "a=b" },
      ],
    });
  }),
);

it.effect("start rejects a repeated --option before reaching the server", () =>
  Effect.gen(function* () {
    const error = yield* Command.runWith(threadCommand, { version: "0.0.0" })([
      "start",
      ".",
      "hi",
      "--provider",
      "codex",
      "--model",
      "gpt-6.1-sol",
      "--option",
      "reasoningEffort=high",
      "--option",
      "reasoningEffort=low",
    ]).pipe(Effect.flip);

    assert.strictEqual(error.message, "--option reasoningEffort is given more than once.");
  }).pipe(
    Effect.provide(
      Layer.mergeAll(NodeServices.layer, NodeCrypto.layer, NetService.layer, TestConsole.layer),
    ),
  ),
);

/** Serves t3_thread_read pages the way the server does: positions count every item. */
const timelineTools = (types: ReadonlyArray<string>) => {
  const items = types.map((type, position) => ({ position, itemId: `item-${position}`, type }));
  const served: Array<number> = [];
  const call = ((_tool: string, input: unknown) => {
    const args = input as { readonly afterPosition?: number; readonly limit: number };
    // Scanning one match past the page keeps reads of huge fixtures linear.
    const matching: typeof items = [];
    for (let position = (args.afterPosition ?? -1) + 1; position < items.length; position++) {
      const item = items[position]!;
      if (["user_message", "assistant_message", "proposed_plan"].includes(item.type)) {
        matching.push(item);
        if (matching.length > args.limit) break;
      }
    }
    const page = matching.slice(0, args.limit);
    served.push(page.length);
    return Effect.succeed({
      thread: { itemCount: items.length },
      items: page,
      nextPosition: page.at(-1)?.position ?? null,
      hasMore: matching.length > page.length,
    });
  }) as ThreadTools["call"];
  const latest = (count: number) =>
    items
      .filter((item) => item.type === "user_message" || item.type === "assistant_message")
      .slice(-count)
      .map((item) => item.itemId);
  return { tools: { call } satisfies ThreadTools, served, latest };
};

const tail = (tools: number) => [...Array<string>(tools).fill("tool_call"), "assistant_message"];

it.effect("show reads the end of a long thread, not its whole history", () =>
  Effect.gen(function* () {
    const { tools, served, latest } = timelineTools([
      ...Array.from({ length: 1000 }, (_, index) =>
        index % 2 === 0 ? "user_message" : "assistant_message",
      ),
      ...Array.from({ length: 10 }, () => tail(30)).flat(),
      "proposed_plan",
    ]);

    const { messages } = yield* readLatestMessages(tools, threadId, 10);

    assert.deepStrictEqual(
      messages.map((item) => item.itemId),
      latest(10),
    );
    assert.isBelow(
      served.reduce((sum, count) => sum + count, 0),
      100,
    );
  }),
);

it.effect("show widens back to the first item when the thread has fewer messages", () =>
  Effect.gen(function* () {
    const { tools, latest } = timelineTools([
      "user_message",
      ...Array.from({ length: 4 }, () => tail(150)).flat(),
    ]);

    const { messages } = yield* readLatestMessages(tools, threadId, 10);

    assert.deepStrictEqual(
      messages.map((item) => item.itemId),
      latest(10),
    );
    assert.lengthOf(messages, 5);
  }),
);

it.effect("show returns a --messages count larger than one call can spread", () =>
  Effect.gen(function* () {
    const { tools, latest } = timelineTools(Array<string>(200_000).fill("assistant_message"));

    const { messages } = yield* readLatestMessages(tools, threadId, 200_000);

    assert.deepStrictEqual(
      messages.map((item) => item.itemId),
      latest(200_000),
    );
  }),
);

it("titles from a long first line without splitting an emoji", () => {
  const title = titleFromMessage(`${"a".repeat(78)}😀 and the rest of a long first line`);
  assert.strictEqual(title, `${"a".repeat(78)}…`);
});

const git = Effect.fn("test.git")(function* (cwd: string, args: ReadonlyArray<string>) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const exitCode = yield* spawner.exitCode(ChildProcess.make("git", args, { cwd }));
  assert.strictEqual(Number(exitCode), 0, `git ${args.join(" ")}`);
});

const commitAll = (cwd: string) =>
  Effect.andThen(
    git(cwd, ["add", "."]),
    git(cwd, [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.test",
      "commit",
      "--quiet",
      "-m",
      "initial",
    ]),
  );

it.live("resolves a path inside a git worktree of the project's repository to that project", () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-thread-worktree-" });
    const repo = path.join(root, "sample");
    const worktree = path.join(root, "worktrees", "sample", "t3-8ff64c24");
    const feature = path.join(root, "wt", "feature");
    const featureWorktree = path.join(root, "worktrees", "feature", "t3-1a2b3c4d");
    yield* fileSystem.makeDirectory(path.join(repo, "pkg"), { recursive: true });
    yield* fileSystem.writeFileString(path.join(repo, "pkg", "index.ts"), "export {};\n");
    yield* git(repo, ["init", "--quiet", "-b", "main"]);
    yield* commitAll(repo);
    yield* git(repo, ["worktree", "add", "--quiet", "-b", "t3/8ff64c24", worktree]);
    yield* git(repo, ["worktree", "add", "--quiet", "-b", "feature", feature]);
    yield* git(feature, ["worktree", "add", "--quiet", "-b", "t3/1a2b3c4d", featureWorktree]);

    const project = (id: string, workspaceRoot: string) => ({
      id: ProjectId.make(id),
      title: path.basename(workspaceRoot),
      workspaceRoot,
    });
    const sample = project("project-sample", repo);
    const featureProject = project("project-feature", feature);
    const resolveFrom = (
      projects: ReadonlyArray<ReturnType<typeof project>>,
      workingDirectory: string,
      identifier = ".",
    ) =>
      resolveProject(
        scriptedTools({ t3_project_list: [{ projects, nextCursor: null }] }).tools,
        identifier,
      ).pipe(Effect.provideService(HostProcess.WorkingDirectory, workingDirectory));

    assert.deepStrictEqual(yield* resolveFrom([sample], worktree), sample);
    assert.deepStrictEqual(yield* resolveFrom([sample], path.join(worktree, "pkg")), sample);
    assert.deepStrictEqual(yield* resolveFrom([sample], worktree, "pkg/index.ts"), sample);
    assert.deepStrictEqual(yield* resolveFrom([featureProject], featureWorktree), featureProject);
    const ambiguous = yield* Effect.flip(resolveFrom([sample, featureProject], featureWorktree));
    assert.strictEqual(ambiguous._tag, "ThreadUsageError");
    assert.include(ambiguous.message, "sample (project-sample)");
    assert.include(ambiguous.message, "feature (project-feature)");
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
