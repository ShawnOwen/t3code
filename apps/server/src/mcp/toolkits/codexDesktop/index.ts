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
import * as ProjectService from "../../../project/ProjectService.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { newCommandId } from "../../threadAccess.ts";

const selection = {
  environmentId: OrchestratorMcpEnvironmentTarget,
  selector: TrimmedNonEmptyString,
};

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
};

export const CodexDesktopImportResult = Schema.Struct({
  sourceProjectId: Schema.String,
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
      workspaceError: Schema.optional(Schema.String),
    }),
  ),
});

const ImportTool = Tool.make("t3_codex_project_import", {
  ...shared,
  description:
    "Preview or import a local Codex Desktop project by ID, exact name, or absolute root. Defaults to preview. Each root becomes a T3 project with imported session history.",
  parameters: Schema.Struct({
    ...selection,
    apply: Schema.optional(Schema.Boolean),
  }),
  success: CodexDesktopImportResult,
  dependencies: [
    AgentSessionImporter.AgentSessionImporter,
    AgentSessionScanner.AgentSessionScanner,
    McpInvocationContext.McpInvocationContext,
    ProjectService.ProjectService,
    SecureRandom.SecureRandom,
    ThreadManagementService.ThreadManagementService,
  ],
}).annotate(Tool.Destructive, true);

export const toolkit = Toolkit.make(ImportTool);

const requestFailure = (cause: { readonly message: string }) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message: cause.message });

export const layer = McpToolAccess.toLayer(toolkit, {
  // The local Desktop profile is private even when the caller only requests a preview.
  t3_codex_project_import: McpToolAccess.writesEnvironment((input, check) =>
    Effect.gen(function* () {
      const scanner = yield* AgentSessionScanner.AgentSessionScanner;
      const projects = yield* ProjectService.ProjectService;
      const importer = yield* AgentSessionImporter.AgentSessionImporter;
      const source = yield* scanner
        .codexDesktopProject(input.selector)
        .pipe(
          Effect.mapError((error) =>
            requestFailure(error.cause instanceof Error ? error.cause : error),
          ),
        );
      const results = yield* Effect.forEach(source.roots, (workspaceRoot, index) =>
        Effect.gen(function* () {
          const sessions = source.sessions.filter(
            (session) => session.workspaceRoot === workspaceRoot,
          );
          const sessionCount = sessions.length;
          const found = yield* Effect.result(projects.getByWorkspaceRoot(workspaceRoot));
          if (found._tag === "Failure" || input.apply !== true) {
            return {
              workspaceRoot,
              projectId:
                found._tag === "Success"
                  ? (Option.getOrUndefined(found.success)?.id ?? null)
                  : null,
              sessionCount,
              importedCount: 0,
              skippedCount: input.apply === true ? sessionCount : 0,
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
                  title: source.roots.length > 1 ? `${source.name} (${index + 1})` : source.name,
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

          const history = yield* importer
            .importDesktopAgentThreads({
              projectId: project.id,
              expectedWorkspaceRoot: project.workspaceRoot,
              project: {
                ...source,
                sessions: sessions.map((session) => ({
                  ...session,
                  workspaceRoot: project.workspaceRoot,
                })),
              },
            })
            .pipe(Effect.mapError(requestFailure));

          return { workspaceRoot, projectId: project.id, sessionCount, ...history };
        }),
      );
      return {
        sourceProjectId: source.id,
        title: source.name,
        applied: input.apply === true,
        unassignedCount: source.sessions.filter((session) => session.workspaceRoot === null).length,
        workspaces: results,
      };
    }),
  ),
});
