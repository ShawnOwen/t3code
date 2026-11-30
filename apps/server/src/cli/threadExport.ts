import { OrchestratorMcpThreadReadResult, ThreadId } from "@t3tools/contracts";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";
import { Argument, Command, Flag } from "effect/cli";

import {
  makePortableThreadExport,
  PORTABLE_EXPORT_ITEM_CHAR_LIMIT,
  PORTABLE_EXPORT_ITEM_LIMIT,
} from "../project/PortableThreadExport.ts";
import { projectLocationFlags } from "./config.ts";

const ProjectWorkspace = Schema.Struct({ workspaceRoot: Schema.String });
const parseThreadId = Schema.decodeUnknownEffect(ThreadId);
const encodeJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

export const threadExportCommand = Command.make("export", {
  ...projectLocationFlags,
  thread: Argument.String("thread").pipe(Argument.withDescription("Thread id.")),
  output: Flag.String("output").pipe(
    Flag.withDescription("New local file for the portable conversation history."),
  ),
}).pipe(
  Command.withDescription("Export recent user and assistant messages as a portable history file."),
  Command.withHandler(
    Effect.fn("cli.thread.export")(function* (flags) {
      const { withThreadTools, reportThreadErrors } = yield* Effect.promise(
        () => import("./thread.ts"),
      );
      const threadId = yield* parseThreadId(flags.thread.trim());
      const artifact = yield* withThreadTools({ baseDir: flags.baseDir, json: false }, (tools) =>
        Effect.gen(function* () {
          const history = yield* tools.call(
            "t3_thread_read",
            {
              threadId,
              view: "messages",
              limit: PORTABLE_EXPORT_ITEM_LIMIT,
              maxCharsPerItem: PORTABLE_EXPORT_ITEM_CHAR_LIMIT,
              runLimit: 1,
            },
            OrchestratorMcpThreadReadResult,
          );
          const project = yield* tools.call(
            "t3_project_read",
            { projectId: history.thread.projectId },
            ProjectWorkspace,
          );
          return makePortableThreadExport(
            history.thread,
            project,
            history.items,
            history.hasMore || history.earlierPosition != null,
          );
        }),
      ).pipe(reportThreadErrors);
      const fs = yield* FileSystem.FileSystem;
      yield* fs.writeFileString(flags.output, encodeJson(artifact) + "\n", {
        flag: "wx",
        mode: 0o600,
      });
      yield* Console.log(`Exported ${artifact.messages.length} messages to ${flags.output}.`);
    }),
  ),
);
