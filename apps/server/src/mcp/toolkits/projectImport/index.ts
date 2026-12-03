import {
  NonNegativeInt,
  OrchestratorMcpEnvironmentTarget,
  OrchestratorMcpFailure,
  ProjectId,
  TrimmedNonEmptyString,
} from "@t3tools/contracts";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Tool, Toolkit } from "effect/ai";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as AgentSessionImporter from "../../../project/AgentSessionImporter.ts";
import * as AgentSessionScanner from "../../../project/AgentSessionScanner.ts";
import { claudeCodeThreads, readClaudeCodeProject } from "../../../project/ClaudeCodeSource.ts";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { newCommandId } from "../../threadAccess.ts";

export const ProjectImportProvider = Schema.Literals(["codex-desktop", "claude-code"]);

const MAX_PROJECT_IMPORT_SESSION_IDS = 50;

const selection = {
  environmentId: OrchestratorMcpEnvironmentTarget,
  selector: TrimmedNonEmptyString,
  sessionIds: Schema.optional(
    Schema.Array(TrimmedNonEmptyString).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(MAX_PROJECT_IMPORT_SESSION_IDS),
    ),
  ),
};

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
};

export const ProjectImportResult = Schema.Struct({
  sourceProjectId: Schema.String,
  sourceProvider: Schema.optional(ProjectImportProvider),
  sourceProfile: Schema.optional(Schema.String),
  title: Schema.String,
  applied: Schema.Boolean,
  unassignedCount: NonNegativeInt,
  workspaces: Schema.Array(
    Schema.Struct({
      workspaceRoot: Schema.String,
      projectId: Schema.NullOr(ProjectId),
      sessionCount: NonNegativeInt,
      importedCount: NonNegativeInt,
      skippedCount: NonNegativeInt,
      unchangedCount: Schema.optional(NonNegativeInt),
      divergedCount: Schema.optional(NonNegativeInt),
      linkedCount: Schema.optional(NonNegativeInt),
      deferredCount: Schema.optional(NonNegativeInt),
      workspaceError: Schema.optional(Schema.String),
    }),
  ),
});

const importDefinition = {
  ...shared,
  description:
    "Preview or import a local Codex Desktop project by ID, exact name, or absolute root. Defaults to preview. Each root becomes a T3 project with imported session history.",
  parameters: Schema.Struct({
    ...selection,
    apply: Schema.optional(Schema.Boolean),
  }),
  success: ProjectImportResult,
  dependencies: [
    AgentSessionImporter.AgentSessionImporter,
    AgentSessionScanner.AgentSessionScanner,
    McpInvocationContext.McpInvocationContext,
    ProjectService.ProjectService,
    SecureRandom.SecureRandom,
    ThreadManagementService.ThreadManagementService,
  ],
};

const CodexImportTool = Tool.make("t3_codex_project_import", importDefinition).annotate(
  Tool.Destructive,
  true,
);
const ProjectImportTool = Tool.make("t3_project_import", {
  ...importDefinition,
  description:
    "Preview or import a local Codex Desktop or Claude Code project and its session history.",
  parameters: Schema.Struct({
    ...selection,
    from: ProjectImportProvider,
    apply: Schema.optional(Schema.Boolean),
  }),
}).annotate(Tool.Destructive, true);

export const toolkit = Toolkit.make(CodexImportTool, ProjectImportTool);

const requestFailure = (cause: { readonly message: string }) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message: cause.message });

const importProject = Effect.fn("importProject")(function* <R>(
  input: {
    readonly selector: string;
    readonly from: typeof ProjectImportProvider.Type;
    readonly apply?: boolean | undefined;
    readonly sessionIds?: ReadonlyArray<string> | undefined;
  },
  check: Effect.Effect<unknown, OrchestratorMcpFailure, R>,
) {
  if (input.sessionIds !== undefined && input.from !== "codex-desktop") {
    return yield* requestFailure(
      new Error("Session batches are supported for Codex Desktop projects."),
    );
  }
  const scanner = yield* AgentSessionScanner.AgentSessionScanner;
  const projects = yield* ProjectService.ProjectService;
  const importer = yield* AgentSessionImporter.AgentSessionImporter;
  const selection =
    input.from === "codex-desktop"
      ? {
          provider: input.from,
          project: yield* scanner
            .codexDesktopProject(input.selector)
            .pipe(
              Effect.mapError((error) =>
                requestFailure(error.cause instanceof Error ? error.cause : error),
              ),
            ),
        }
      : {
          provider: input.from,
          project: yield* Effect.tryPromise({
            try: () => readClaudeCodeProject(input.selector),
            catch: (error) =>
              requestFailure(error instanceof Error ? error : new Error(String(error))),
          }),
        };
  const source = selection.project;
  const selectedIds = input.sessionIds === undefined ? undefined : new Set(input.sessionIds);
  const selectedSessions = source.sessions.filter(
    (session) => selectedIds?.has(session.id) ?? true,
  );
  if (
    selectedIds !== undefined &&
    (selectedSessions.length !== selectedIds.size ||
      selectedSessions.some((session) => session.workspaceRoot === null))
  ) {
    return yield* requestFailure(
      new Error(
        "Each requested session must belong to this project and have an assigned workspace.",
      ),
    );
  }
  const roots = source.roots.filter(
    (root) =>
      selectedIds === undefined ||
      selectedSessions.some((session) => session.workspaceRoot === root),
  );
  const results = yield* Effect.forEach(roots, (workspaceRoot) =>
    Effect.gen(function* () {
      const sessions = selectedSessions.filter(
        (session) => session.workspaceRoot === workspaceRoot,
      );
      const sessionCount = sessions.length;
      const found = yield* Effect.result(projects.getByWorkspaceRoot(workspaceRoot));
      if (found._tag === "Failure" || input.apply !== true) {
        return {
          workspaceRoot,
          projectId:
            found._tag === "Success" ? (Option.getOrUndefined(found.success)?.id ?? null) : null,
          sessionCount,
          importedCount: 0,
          skippedCount: input.apply === true ? sessionCount : 0,
          unchangedCount: 0,
          divergedCount: 0,
          linkedCount: 0,
          deferredCount: 0,
          ...(found._tag === "Failure" ? { workspaceError: found.failure.message } : {}),
        };
      }

      yield* check;
      const project = yield* Option.match(found.success, {
        onSome: Effect.succeed,
        onNone: Effect.fnUntraced(function* () {
          const commandId = yield* newCommandId();
          return yield* projects
            .create({
              commandId,
              projectId: ProjectId.make(commandId),
              title:
                source.roots.length > 1
                  ? `${source.name} (${source.roots.indexOf(workspaceRoot) + 1})`
                  : source.name,
              workspaceRoot,
            })
            .pipe(
              Effect.catchTags({
                ProjectConflictError: (error) =>
                  projects.getById(error.conflictingProjectId).pipe(
                    Effect.flatMap(
                      Option.match({
                        onSome: Effect.succeed,
                        onNone: () => Effect.fail(error),
                      }),
                    ),
                  ),
              }),
            );
        }),
      }).pipe(Effect.mapError(requestFailure));

      const target = { projectId: project.id, expectedWorkspaceRoot: project.workspaceRoot };
      const history = yield* (
        selection.provider === "codex-desktop"
          ? importer.importDesktopAgentThreads({
              ...target,
              sessionIds: selectedIds,
              project: {
                ...selection.project,
                sessions: selection.project.sessions
                  .filter((session) => session.workspaceRoot === workspaceRoot)
                  .map((session) => ({ ...session, workspaceRoot: project.workspaceRoot })),
              },
            })
          : importer.importSelectedAgentThreads({
              ...target,
              source: {
                provider: "claude-code",
                profileKey: selection.project.profileKey,
                projectId: selection.project.id,
              },
              threads: claudeCodeThreads(selection.project, workspaceRoot, project.workspaceRoot),
              origins: new Map(sessions.map((session) => [session.id, session])),
            })
      ).pipe(Effect.mapError(requestFailure));

      return { workspaceRoot, projectId: project.id, sessionCount, ...history };
    }),
  );
  return {
    sourceProjectId: source.id,
    sourceProvider: input.from,
    ...(selection.provider === "claude-code"
      ? { sourceProfile: selection.project.profileKey }
      : {}),
    title: source.name,
    applied: input.apply === true,
    unassignedCount: selectedSessions.filter((session) => session.workspaceRoot === null).length,
    workspaces: results,
  };
});

export const layer = McpToolAccess.toLayer(toolkit, {
  // Source profiles are private even in preview mode.
  t3_project_import: McpToolAccess.writesEnvironment(importProject),
  t3_codex_project_import: McpToolAccess.writesEnvironment((input, check) =>
    importProject({ ...input, from: "codex-desktop" }, check),
  ),
});
