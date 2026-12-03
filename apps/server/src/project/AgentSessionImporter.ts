import {
  DEFAULT_MODEL,
  DEFAULT_MODEL_BY_PROVIDER,
  DEFAULT_PROVIDER_INTERACTION_MODE,
  DEFAULT_RUNTIME_MODE,
  isRuntimeModeAbove,
  AgentSessionImportProjectChangedError,
  AgentSessionImportProjectNotFoundError,
  AgentSessionScanError,
  AgentSessionSource,
  EventId,
  MessageId,
  ProjectId,
  ProviderDriverKind,
  ThreadId,
  TurnItemId,
  type AgentSessionImportInput,
  type AgentSessionImportResult,
  type OrchestrationV2AppThread,
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ProviderThread,
  type OrchestrationV2TurnItem,
} from "@t3tools/contracts";
import { normalizeProjectPathForComparison } from "@t3tools/shared/path";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import * as EventSink from "../orchestration-v2/EventSink.ts";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import * as ThreadCommandExecutor from "../orchestration-v2/ThreadCommandExecutor.ts";
import * as ProviderSessionRuntime from "../persistence/ProviderSessionRuntime.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as AgentSessionScanner from "./AgentSessionScanner.ts";
import type { CodexDesktopProjectSelection } from "./CodexDesktopSource.ts";
import * as ProjectService from "./ProjectService.ts";

const isProjectionStoreThreadNotFoundError = Schema.is(
  ProjectionStore.ProjectionStoreThreadNotFoundError,
);

const IMPORT_EVENT_PREFIX = "agent-session-import:v2";
const CLAUDE_SESSION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class AgentSessionUnresumableSessionError extends Schema.TaggedError<AgentSessionUnresumableSessionError>()(
  "AgentSessionUnresumableSessionError",
  {
    source: AgentSessionSource,
    providerSessionId: Schema.String,
  },
) {
  override get message(): string {
    return `Session '${this.providerSessionId}' from '${this.source}' cannot be resumed.`;
  }
}

class AgentSessionThreadProjectConflictError extends Schema.TaggedError<AgentSessionThreadProjectConflictError>()(
  "AgentSessionThreadProjectConflictError",
  {
    threadId: ThreadId,
    expectedProjectId: ProjectId,
    actualProjectId: ProjectId,
  },
) {
  override get message(): string {
    return `Imported thread '${this.threadId}' belongs to project '${this.actualProjectId}', not '${this.expectedProjectId}'.`;
  }
}

class AgentSessionThreadModifiedError extends Schema.TaggedError<AgentSessionThreadModifiedError>()(
  "AgentSessionThreadModifiedError",
  { threadId: ThreadId },
) {
  override get message(): string {
    return `Imported thread '${this.threadId}' already contains non-imported activity.`;
  }
}

// ACP imports read the history while holding the session-mutation lock, and an agent can
// leave session/resume or initialize unanswered. Longer than session/load's own deadline.
const NATIVE_HISTORY_READ_TIMEOUT = "2 minutes";

/**
 * Whether a thread bound to a native session still lacks its native history.
 * Once a turn has run, the native session also holds that turn's messages, so
 * its history can no longer be imported as run-less items.
 */
export function isNativeHistoryPending(input: {
  readonly historyOrigin: OrchestrationV2AppThread["historyOrigin"];
  readonly hasRun: boolean;
}): boolean {
  return input.historyOrigin !== "v1_import" && !input.hasRun;
}

function dateTime(value: string): DateTime.Utc {
  return DateTime.makeUnsafe(value);
}

type HistoryMessage = Omit<AgentSessionScanner.AgentSessionThreadMessage, "role"> & {
  readonly role: AgentSessionScanner.AgentSessionThreadMessage["role"] | "reasoning";
};

function messageSuffix(index: number, message: HistoryMessage): string {
  return message.sourceItemId === undefined
    ? String(index).padStart(6, "0")
    : `source:${encodeURIComponent(message.sourceItemId)}`;
}

function messageEvents(input: {
  readonly threadId: ThreadId;
  readonly index: number;
  readonly message: HistoryMessage;
}): ReadonlyArray<OrchestrationV2DomainEvent> {
  const ordinal = input.index + 1;
  const suffix = messageSuffix(input.index, input.message);
  const messageId = MessageId.make(`${input.threadId}:${suffix}`);
  const turnItemId = TurnItemId.make(
    `${IMPORT_EVENT_PREFIX}:turn-item:${input.threadId}:${suffix}`,
  );
  const at = dateTime(input.message.createdAt);
  const common = {
    id: turnItemId,
    threadId: input.threadId,
    runId: null,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal,
    status: "completed" as const,
    title: null,
    startedAt: at,
    completedAt: at,
    updatedAt: at,
  };
  const turnItemEvent = (payload: OrchestrationV2TurnItem): OrchestrationV2DomainEvent => ({
    id: EventId.make(turnItemId),
    type: "turn-item.updated",
    threadId: input.threadId,
    occurredAt: at,
    payload,
  });
  if (input.message.role === "reasoning") {
    return [
      turnItemEvent({ ...common, type: "reasoning", text: input.message.text, streaming: false }),
    ];
  }
  const message: OrchestrationV2ConversationMessage = {
    createdBy: input.message.role === "user" ? "user" : "agent",
    creationSource: "server",
    id: messageId,
    threadId: input.threadId,
    runId: null,
    nodeId: null,
    role: input.message.role,
    text: input.message.text,
    attachments: [],
    streaming: false,
    createdAt: at,
    updatedAt: at,
  };
  const turnItem: OrchestrationV2TurnItem =
    input.message.role === "user"
      ? {
          ...common,
          createdBy: "user",
          creationSource: "server",
          type: "user_message",
          messageId,
          inputIntent: "turn_start",
          text: input.message.text,
          attachments: [],
        }
      : {
          ...common,
          type: "assistant_message",
          messageId,
          text: input.message.text,
          streaming: false,
        };
  return [
    {
      id: EventId.make(`${IMPORT_EVENT_PREFIX}:message:${input.threadId}:${suffix}`),
      type: "message.updated",
      threadId: input.threadId,
      occurredAt: at,
      payload: message,
    },
    turnItemEvent(turnItem),
  ];
}

interface SelectedSessionOrigin {
  readonly cwd: string;
  readonly branch: string | null;
  readonly archivedAt: string | null;
}

interface SelectedAgentThreads {
  readonly source: {
    readonly provider: "claude-code";
    readonly profileKey: string;
    readonly projectId: string;
  };
  readonly threads: Stream.Stream<
    AgentSessionScanner.AgentSessionRecentThread,
    AgentSessionScanError
  >;
  readonly origins: ReadonlyMap<string, SelectedSessionOrigin>;
}

function importProvenanceEvent(input: {
  readonly threadId: ThreadId;
  readonly sourceThreadId: string;
  readonly sourceLabel: string;
  readonly profileKey?: string;
  readonly projectId: string;
  readonly cwd: string;
  readonly branch: string | null;
  readonly at: DateTime.Utc;
}): OrchestrationV2DomainEvent {
  const id = `${IMPORT_EVENT_PREFIX}:origin:${input.threadId}`;
  const origin = [
    `${input.sourceLabel} project ${input.projectId}, session ${input.sourceThreadId}`,
    ...(input.profileKey === undefined ? [] : [`Source profile ${input.profileKey}`]),
    `Original working directory ${input.cwd}`,
    ...(input.branch === null ? [] : [`Original branch ${input.branch}`]),
  ].join("\n");
  return {
    id: EventId.make(id),
    type: "turn-item.updated",
    threadId: input.threadId,
    occurredAt: input.at,
    payload: {
      id: TurnItemId.make(id),
      threadId: input.threadId,
      runId: null,
      nodeId: null,
      providerThreadId: null,
      providerTurnId: null,
      nativeItemRef: null,
      parentItemId: null,
      ordinal: 0,
      status: "completed",
      title: null,
      startedAt: input.at,
      completedAt: input.at,
      updatedAt: input.at,
      type: "system_notice",
      message: origin,
    },
  };
}

const make = Effect.gen(function* () {
  const scanner = yield* AgentSessionScanner.AgentSessionScanner;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const projects = yield* ProjectService.ProjectService;
  const eventSink = yield* EventSink.EventSinkV2;
  const idAllocator = yield* IdAllocator.IdAllocatorV2;
  const runtimes = yield* ProviderSessionRuntime.ProviderSessionRuntimeRepository;
  const registry = yield* ProviderAdapterRegistry.ProviderAdapterRegistryV2;
  const threadCommands = yield* ThreadCommandExecutor.ThreadCommandExecutor;
  const settingsService = yield* ServerSettings.ServerSettingsService;
  const ceiling = settingsService.managedPolicy?.limits?.maxRuntimeMode;

  /**
   * A linked import shares one native transcript with the app that started it, so
   * both sides can append to it. Refresh by stable native message IDs: append what
   * another app wrote after T3's runs, skip what those runs wrote, and stop on a
   * rewritten source. `snapshot` hands the thread back to the snapshot refresh.
   */
  const refreshLinkedThread = Effect.fnUntraced(function* <E, R>(input: {
    readonly threadId: ThreadId;
    readonly thread: AgentSessionScanner.AgentSessionThread;
    readonly existing: {
      readonly messages: ReadonlyArray<{
        readonly id: string;
        readonly runId: unknown;
        readonly text: string;
      }>;
    };
    readonly providerThread: OrchestrationV2ProviderThread;
    readonly providerThreadEvent: OrchestrationV2DomainEvent;
    readonly persist: Effect.Effect<unknown, E, R>;
  }) {
    const { runs, providerThreads } = yield* orchestrator.getThreadRecords(input.threadId, [
      "runs",
      "providerThreads",
    ]);
    const linkedHere = providerThreads.some((thread) => thread.id === input.providerThread.id);
    // A snapshot that already ran in T3 continues its own native session; relinking it
    // would resume a transcript without the turns the thread shows.
    if (!linkedHere && (runs.length > 0 || providerThreads.length > 0)) {
      return "snapshot" as const;
    }
    // A run still writing to the transcript is read on a later pass, once it ends.
    if (runs.some((run) => run.completedAt === null)) return "deferred" as const;
    const messages = input.thread.messages;
    const nativeIds = messages.map(
      (message, index) => `${input.threadId}:${messageSuffix(index, message)}`,
    );
    const stableIds = messages.every((message) => message.sourceItemId !== undefined);
    // Position-based IDs shift once T3 or a truncated window adds messages.
    if (!stableIds && (runs.length > 0 || input.thread.omittedMessageCount > 0)) {
      return "diverged" as const;
    }
    const nativeById = new Map(nativeIds.map((id, index) => [id, messages[index]!]));
    for (const message of input.existing.messages) {
      if (message.runId !== null) continue;
      const native = nativeById.get(message.id);
      if (native === undefined) {
        if (input.thread.omittedMessageCount === 0) return "diverged" as const;
        continue;
      }
      if (native.text !== message.text) return "diverged" as const;
    }
    const known = new Set(input.existing.messages.map((message) => message.id));
    // Only a run that started wrote to the transcript.
    const runWindows = runs.flatMap((run) =>
      run.startedAt === null || run.completedAt === null
        ? []
        : [
            [
              DateTime.toEpochMillis(run.startedAt),
              DateTime.toEpochMillis(run.completedAt),
            ] as const,
          ],
    );
    // Each turn written elsewhere follows the latest run that started before it.
    const startedRuns = runs.flatMap((run) =>
      run.startedAt === null
        ? []
        : [{ ordinal: run.ordinal, startedAt: DateTime.toEpochMillis(run.startedAt) }],
    );
    const runlessPlacement = new Map<string, number>();
    const additions = messages.flatMap((message, index) => {
      if (known.has(nativeIds[index]!)) return [];
      const at = Date.parse(message.createdAt);
      if (runWindows.some(([start, end]) => at >= start && at <= end)) return [];
      const events = messageEvents({ threadId: input.threadId, index, message });
      const precedingRun = startedRuns.reduce<number | undefined>(
        (latest, run) =>
          run.startedAt <= at && (latest === undefined || run.ordinal > latest)
            ? run.ordinal
            : latest,
        undefined,
      );
      if (precedingRun !== undefined) {
        for (const event of events) {
          if (event.type === "turn-item.updated") {
            runlessPlacement.set(event.payload.id, precedingRun);
          }
        }
      }
      return events;
    });
    if (additions.length === 0 && linkedHere) return "unchanged" as const;
    const committed = yield* eventSink.write({
      ...(linkedHere ? {} : { unlessNativeThreadOwned: input.providerThread }),
      ...(runlessPlacement.size === 0 ? {} : { runlessPlacement }),
      events: [...additions, ...(linkedHere ? [] : [input.providerThreadEvent])],
    });
    // Another T3 thread owns this native session: keep this thread a snapshot.
    if (committed.length === 0) return "snapshot" as const;
    if (!linkedHere) yield* input.persist;
    return linkedHere
      ? ("appended" as const)
      : additions.length > 0
        ? ("linked-and-appended" as const)
        : ("linked" as const);
  });

  const importRecentAgentThreads = Effect.fn("importRecentAgentThreadsV2")(function* (
    input: AgentSessionImportInput & {
      readonly project?: CodexDesktopProjectSelection;
      readonly sessionIds?: ReadonlySet<string> | undefined;
      readonly selected?: SelectedAgentThreads;
    },
  ) {
    const project = yield* projects.getById(input.projectId).pipe(
      Effect.mapError((cause) => new AgentSessionScanError({ operation: "read-projects", cause })),
      Effect.flatMap(
        Option.match({
          onNone: () =>
            Effect.fail(new AgentSessionImportProjectNotFoundError({ projectId: input.projectId })),
          onSome: Effect.succeed,
        }),
      ),
    );
    if (
      input.expectedWorkspaceRoot !== undefined &&
      normalizeProjectPathForComparison(project.workspaceRoot) !==
        normalizeProjectPathForComparison(input.expectedWorkspaceRoot)
    ) {
      return yield* new AgentSessionImportProjectChangedError({ projectId: input.projectId });
    }
    // Imports run in full access, except under a policy ceiling: then in the project's default,
    // which the policy keeps under it, so imported threads never sit above the ceiling.
    const runtimeMode =
      ceiling === undefined
        ? DEFAULT_RUNTIME_MODE
        : yield* settingsService.getSettings.pipe(
            Effect.mapError(
              (cause) => new AgentSessionScanError({ operation: "read-settings", cause }),
            ),
            Effect.map((settings) => {
              const mode = resolveProjectSettings(settings, input.projectId, project).settings
                .defaultRuntimeMode;
              return isRuntimeModeAbove(mode, ceiling) ? ceiling : mode;
            }),
          );
    const detached = input.project !== undefined || input.selected !== undefined;
    const runtimeRows = !detached
      ? yield* runtimes
          .list()
          .pipe(
            Effect.mapError(
              (cause) => new AgentSessionScanError({ operation: "read-projects", cause }),
            ),
          )
      : [];
    // The thread's project owns its transcripts: a linked worktree import records the worktree as cwd.
    const completedSources = (yield* Effect.forEach(runtimeRows, (runtime) => {
      const imported = AgentSessionScanner.decodeImportedTranscriptPayload(
        runtime.runtimePayload,
      ).pipe(Option.flatMapNullishOr((payload) => payload.importedTranscripts));
      if (Option.isNone(imported) || imported.value.length === 0) return Effect.succeed([]);
      return orchestrator.getThreadRecords(runtime.threadId, []).pipe(
        Effect.map(({ thread }) => (thread.projectId === input.projectId ? imported.value : [])),
        Effect.catch((cause) =>
          isProjectionStoreThreadNotFoundError(cause.cause)
            ? Effect.succeed([])
            : Effect.fail(new AgentSessionScanError({ operation: "read-projects", cause })),
        ),
      );
    })).flat();
    const outcomes =
      input.selected?.threads ??
      (input.project === undefined
        ? scanner.recentThreads(project.workspaceRoot, completedSources)
        : scanner.codexDesktopThreads(input.project, project.workspaceRoot, [], input.sessionIds));
    const importedThreadIds = new Set<ThreadId>();
    let importedCount = 0;
    let skippedCount = 0;
    let unchangedCount = 0;
    let divergedCount = 0;
    let linkedCount = 0;
    let deferredCount = 0;
    const ownedProfiles = new Map<string, boolean>();
    // A selected Claude Code import stays linked to its native session only when the
    // profile is the one this provider instance resumes from; any other profile is a snapshot.
    const linksNativeSession = Effect.fnUntraced(function* (
      thread: AgentSessionScanner.AgentSessionThread,
    ) {
      if (!detached) return true;
      const selected = input.selected;
      if (selected === undefined || thread.source !== "claudeAgent") return false;
      const key = `${thread.providerInstanceId}\0${selected.source.profileKey}`;
      const cached = ownedProfiles.get(key);
      if (cached !== undefined) return cached;
      const owned = yield* scanner.ownsClaudeProfile(
        thread.providerInstanceId,
        selected.source.profileKey,
      );
      ownedProfiles.set(key, owned);
      return owned;
    });

    yield* Stream.runForEach(outcomes, (outcome) =>
      Effect.gen(function* () {
        if (outcome._tag === "Skipped") {
          skippedCount += 1;
          return;
        }
        const source = outcome.source;
        const threadId = ThreadId.make(
          input.selected !== undefined
            ? `import:${input.selected.source.provider}:${encodeURIComponent(input.selected.source.profileKey)}:${source.providerSessionId}`
            : input.project === undefined
              ? `import:${source.providerInstanceId}:${source.providerSessionId}`
              : `import:codex-desktop:${source.providerInstanceId}:${source.providerSessionId}`,
        );
        if (outcome._tag === "AlreadyImported") {
          importedThreadIds.add(threadId);
          return;
        }
        if (outcome._tag === "Duplicate") {
          if (!detached && importedThreadIds.has(threadId)) {
            yield* runtimes.recordImportedTranscript({ threadId, source }).pipe(Effect.ignore);
          }
          return;
        }

        const importThread = Effect.gen(function* () {
          const thread = outcome.thread;
          const selected = input.selected;
          const selectedOrigin = selected?.origins.get(source.providerSessionId);
          if (
            selected !== undefined &&
            (selectedOrigin === undefined || source.provider !== "claudeAgent")
          ) {
            return false;
          }
          const origin =
            selectedOrigin !== undefined && selected !== undefined
              ? {
                  ...selectedOrigin,
                  projectId: selected.source.projectId,
                  sourceLabel: "Claude Code",
                  profileKey: selected.source.profileKey,
                }
              : outcome.codexDesktop === undefined
                ? undefined
                : { ...outcome.codexDesktop, sourceLabel: "Codex Desktop" };
          if (
            thread.source === "claudeAgent" &&
            !CLAUDE_SESSION_ID_PATTERN.test(thread.providerSessionId)
          ) {
            return yield* new AgentSessionUnresumableSessionError({
              source: thread.source,
              providerSessionId: thread.providerSessionId,
            });
          }
          const linked = yield* linksNativeSession(thread);
          const driver = ProviderDriverKind.make(thread.source);
          // Pi resumes by session file path; its session UUID only names the thread.
          const nativeThreadId =
            thread.source === "pi" ? source.filePath : thread.providerSessionId;
          const persistRuntime = runtimes.upsert(
            {
              threadId,
              providerName: driver,
              providerInstanceId: thread.providerInstanceId,
              adapterKey: driver,
              runtimeMode,
              status: "stopped",
              lastSeenAt: thread.updatedAt,
              resumeCursor:
                thread.source === "claudeAgent"
                  ? { threadId, resume: thread.providerSessionId }
                  : { threadId: nativeThreadId },
              runtimePayload: { cwd: outcome.worktree?.path ?? project.workspaceRoot },
            },
            { onConflict: "ignore" },
          );
          const providerThreadId = idAllocator.derive.providerThread({
            driver,
            providerInstanceId: thread.providerInstanceId,
            nativeThreadId,
          });
          const createdAt = dateTime(thread.createdAt);
          const updatedAt = dateTime(thread.updatedAt);
          const providerThread: OrchestrationV2ProviderThread = {
            id: providerThreadId,
            driver,
            providerInstanceId: thread.providerInstanceId,
            providerSessionId: null,
            appThreadId: threadId,
            ownerNodeId: null,
            nativeThreadRef: {
              driver,
              nativeId: nativeThreadId,
              strength: "strong",
            },
            nativeConversationHeadRef: null,
            status: "idle",
            firstRunOrdinal: null,
            lastRunOrdinal: null,
            handoffIds: [],
            forkedFrom: null,
            pendingBackgroundTasks: [],
            createdAt,
            updatedAt,
          };
          const providerThreadEvent = {
            id: EventId.make(`${IMPORT_EVENT_PREFIX}:provider-thread:${providerThreadId}`),
            type: "provider-thread.updated" as const,
            threadId,
            driver,
            providerInstanceId: thread.providerInstanceId,
            occurredAt: updatedAt,
            payload: providerThread,
          };
          const records = orchestrator.getThreadRecords(threadId, ["messages"]);
          const existing = yield* !detached
            ? Effect.option(records)
            : records.pipe(
                Effect.asSome,
                Effect.catchIf(
                  (cause) => isProjectionStoreThreadNotFoundError(cause.cause),
                  () => Effect.succeedNone,
                ),
              );
          if (Option.isSome(existing)) {
            if (existing.value.thread.projectId !== input.projectId) {
              return yield* new AgentSessionThreadProjectConflictError({
                threadId,
                expectedProjectId: input.projectId,
                actualProjectId: existing.value.thread.projectId,
              });
            }
            if (
              existing.value.thread.historyOrigin !== "v1_import" ||
              existing.value.thread.deletedAt !== null
            ) {
              return yield* new AgentSessionThreadModifiedError({ threadId });
            }
            const refreshed =
              detached && linked
                ? yield* refreshLinkedThread({
                    threadId,
                    thread,
                    existing: existing.value,
                    providerThread,
                    providerThreadEvent,
                    persist: persistRuntime.pipe(
                      Effect.andThen(runtimes.recordImportedTranscript({ threadId, source })),
                    ),
                  })
                : ("snapshot" as const);
            if (refreshed !== "snapshot") return refreshed;
            // Refresh a Desktop snapshot only while it is an untouched prefix.
            // Native imports require exact equality before recording a source receipt.
            const stored = detached
              ? existing.value.messages.filter((message) => message.runId === null)
              : existing.value.messages;
            const prefixMatches = stored.every((message, index) => {
              const incoming = thread.messages[index];
              return (
                incoming !== undefined &&
                message.role === incoming.role &&
                message.text === incoming.text &&
                (incoming.sourceItemId === undefined ||
                  message.id === `${threadId}:${messageSuffix(index, incoming)}`)
              );
            });
            if (!prefixMatches) return detached ? ("diverged" as const) : false;
            if (detached) {
              const additions = thread.messages.slice(stored.length);
              if (additions.length === 0) return "unchanged" as const;
              const { runs } = yield* orchestrator.getThreadRecords(threadId, ["runs"]);
              if (runs.length > 0 || thread.omittedMessageCount > 0) return "diverged" as const;
              yield* eventSink.write({
                events: additions.flatMap((message, index) =>
                  messageEvents({ threadId, index: stored.length + index, message }),
                ),
              });
              return true;
            }
            if (stored.length !== thread.messages.length) return false;
            yield* persistRuntime;
            yield* runtimes.recordImportedTranscript({ threadId, source });
            importedThreadIds.add(threadId);
            return null;
          }

          const model = thread.model ?? DEFAULT_MODEL_BY_PROVIDER[driver] ?? DEFAULT_MODEL;
          const appThread: OrchestrationV2AppThread = {
            createdBy: "system",
            creationSource: "server",
            id: threadId,
            projectId: input.projectId,
            title: thread.title.trim() === "" ? "Untitled thread" : thread.title,
            providerInstanceId: thread.providerInstanceId,
            modelSelection: { instanceId: thread.providerInstanceId, model },
            runtimeMode,
            interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,
            branch: outcome.worktree?.branch ?? null,
            worktreePath: outcome.worktree?.path ?? null,
            linkedPullRequest: null,
            branchPullRequest: null,
            activeProviderThreadId: linked ? providerThreadId : null,
            historyOrigin: "v1_import",
            lineage: {
              parentThreadId: null,
              relationshipToParent: null,
              rootThreadId: threadId,
            },
            forkedFrom: null,
            createdAt,
            updatedAt,
            archivedAt: origin?.archivedAt ? dateTime(origin.archivedAt) : null,
            settledOverride: "settled",
            settledAt: updatedAt,
            unsettledAt: null,
            snoozedUntil: null,
            snoozedAt: null,
            pinnedAt: null,
            pinOrderKey: null,
            activeOrderKey: null,
            lastVisitedAt: null,
            deletedAt: null,
          };
          const committed = yield* eventSink.write({
            ...(linked ? { unlessNativeThreadOwned: providerThread } : {}),
            events: [
              {
                id: EventId.make(`${IMPORT_EVENT_PREFIX}:thread:${threadId}:created`),
                type: "thread.created",
                threadId,
                providerInstanceId: thread.providerInstanceId,
                occurredAt: createdAt,
                payload: appThread,
              },
              ...(thread.omittedMessageCount > 0
                ? [
                    {
                      id: EventId.make(`${IMPORT_EVENT_PREFIX}:history-truncated:${threadId}`),
                      type: "turn-item.updated" as const,
                      threadId,
                      occurredAt: createdAt,
                      payload: {
                        id: TurnItemId.make(`${IMPORT_EVENT_PREFIX}:history-truncated:${threadId}`),
                        threadId,
                        runId: null,
                        nodeId: null,
                        providerThreadId: null,
                        providerTurnId: null,
                        nativeItemRef: null,
                        parentItemId: null,
                        ordinal: 0,
                        status: "completed" as const,
                        title: null,
                        startedAt: createdAt,
                        completedAt: createdAt,
                        updatedAt: createdAt,
                        type: "system_notice" as const,
                        message: `${thread.omittedMessageCount} earlier ${thread.omittedMessageCount === 1 ? "message was" : "messages were"} not imported. This thread keeps the first user message and the most recent history. The original session transcript is unchanged.`,
                      },
                    },
                  ]
                : []),
              ...thread.messages.flatMap((message, index) =>
                messageEvents({ threadId, index, message }),
              ),
              ...(linked ? [providerThreadEvent] : []),
              ...(!detached || origin === undefined
                ? []
                : [
                    importProvenanceEvent({
                      threadId,
                      sourceThreadId: source.providerSessionId,
                      ...origin,
                      at: createdAt,
                    }),
                  ]),
            ],
          });
          // Another T3 thread owns this native session; a selected import reports it as skipped.
          if (committed.length === 0) return detached ? false : null;
          if (linked) {
            yield* persistRuntime;
            yield* runtimes.recordImportedTranscript({ threadId, source });
          }
          return true;
        });
        const imported = yield* (
          !detached ? importThread : threadCommands.withLock(threadId, importThread)
        ).pipe(
          Effect.catch((cause) =>
            Effect.logWarning("Could not import an agent session", {
              provider: outcome.thread.source,
              sessionId: outcome.thread.providerSessionId,
              cause,
            }).pipe(Effect.as(false)),
          ),
        );
        if (imported === "linked" || imported === "linked-and-appended") {
          linkedCount += 1;
        }
        if (imported === true || imported === "appended" || imported === "linked-and-appended") {
          importedThreadIds.add(threadId);
          importedCount += 1;
        } else if (imported === "linked") {
          importedThreadIds.add(threadId);
        } else if (imported === "deferred") {
          deferredCount += 1;
        } else if (imported === "unchanged") {
          unchangedCount += 1;
        } else if (imported === false || imported === "diverged") {
          skippedCount += 1;
          if (imported === "diverged") divergedCount += 1;
        }
      }),
    );

    return {
      importedCount,
      skippedCount,
      unchangedCount,
      divergedCount,
      linkedCount,
      deferredCount,
    };
  });

  /**
   * Loading a native session replays its history only into the adapter's own
   * snapshot, so copy that snapshot into the thread as run-less history. The
   * `v1_import` origin keeps it in forks and marks the import done, so a call
   * after a failed read repairs the thread and any later call does nothing.
   */
  const importNativeHistory = Effect.fn("importNativeHistoryV2")(function* (input: {
    readonly threadId: ThreadId;
    readonly workspaceRoot: string;
  }) {
    const pendingThread = Effect.map(
      orchestrator.getThreadRecords(input.threadId, ["providerThreads", "runs"]),
      (records) =>
        isNativeHistoryPending({
          historyOrigin: records.thread.historyOrigin,
          hasRun: records.runs.length > 0,
        })
          ? records
          : null,
    );
    // Thread commands write whole thread rows, so hold their lock from the
    // re-read through the write to keep both this marker and their changes.
    const commit = (messages: ReadonlyArray<HistoryMessage>) =>
      threadCommands.withLock(
        input.threadId,
        Effect.gen(function* () {
          const current = yield* pendingThread;
          if (current === null) return 0;
          yield* eventSink.write({
            events: [
              ...messages.flatMap((message, index) =>
                messageEvents({ threadId: input.threadId, index, message }),
              ),
              {
                id: EventId.make(`${IMPORT_EVENT_PREFIX}:thread:${input.threadId}:native-history`),
                type: "thread.metadata-updated",
                threadId: input.threadId,
                providerInstanceId: current.thread.providerInstanceId,
                occurredAt: yield* DateTime.now,
                payload: { ...current.thread, historyOrigin: "v1_import" },
              },
            ],
          });
          return messages.length;
        }),
      );
    const records = yield* pendingThread;
    if (records === null) return 0;
    const { thread, providerThreads } = records;
    const providerThread = providerThreads.find(
      (candidate) => candidate.appThreadId === input.threadId && candidate.nativeThreadRef !== null,
    );
    const nativeThreadId = providerThread?.nativeThreadRef?.nativeId;
    if (providerThread === undefined || nativeThreadId == null) return 0;
    const providerSessionId = yield* idAllocator.allocate.providerSession({
      providerInstanceId: providerThread.providerInstanceId,
      threadId: input.threadId,
    });
    // The registry admits this open against sign-in changes, like any other open.
    const adapter = yield* registry.get(thread.modelSelection.instanceId);
    const snapshot = yield* adapter
      .openSession({
        threadId: input.threadId,
        providerSessionId,
        modelSelection: thread.modelSelection,
        runtimePolicy: {
          runtimeMode: thread.runtimeMode,
          interactionMode: thread.interactionMode,
          cwd: thread.worktreePath ?? input.workspaceRoot,
        },
        initialNativeThreadId: nativeThreadId,
        ...(providerThread.nativeMetadata?.itemIdentityVersion === undefined
          ? {}
          : {
              initialProviderItemIdentityVersion: providerThread.nativeMetadata.itemIdentityVersion,
            }),
      })
      .pipe(
        Effect.flatMap((session) => session.readThreadSnapshot({ providerThread })),
        Effect.timeout(NATIVE_HISTORY_READ_TIMEOUT),
        Effect.scoped,
      );
    const reasoningIds = new Set(snapshot.reasoningMessageIds);
    const messages = snapshot.messages.flatMap((message) =>
      (message.role === "user" || message.role === "assistant") && message.text.trim() !== ""
        ? [
            {
              role: reasoningIds.has(message.id) ? ("reasoning" as const) : message.role,
              text: message.text,
              createdAt: DateTime.formatIso(message.createdAt),
            },
          ]
        : [],
    );
    // Loading the session can take a while, and the thread is usable meanwhile.
    return yield* commit(messages);
  });

  return {
    importRecentAgentThreads: (input: AgentSessionImportInput) =>
      importRecentAgentThreads(input).pipe(
        Effect.map(({ importedCount, skippedCount }): AgentSessionImportResult => ({
          importedCount,
          skippedCount,
        })),
      ),
    importSelectedAgentThreads: (input: AgentSessionImportInput & SelectedAgentThreads) =>
      importRecentAgentThreads({ ...input, selected: input }),
    importDesktopAgentThreads: (
      input: AgentSessionImportInput & {
        readonly project: CodexDesktopProjectSelection;
        readonly sessionIds?: ReadonlySet<string> | undefined;
      },
    ) => importRecentAgentThreads(input),
    importNativeHistory,
  };
});

type AgentSessionImporterShape = Effect.Success<typeof make>;

export class AgentSessionImporter extends Context.Service<
  AgentSessionImporter,
  AgentSessionImporterShape
>()("t3/project/AgentSessionImporter") {}

export const layer = Layer.effect(AgentSessionImporter, make);
