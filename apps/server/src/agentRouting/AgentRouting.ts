import {
  RoutingHierarchy,
  RoutingIntake,
  RoutingSnapshot,
  type BuilderOccupancyState,
  type RoutingRefusalCode,
  type ThreadAgentId,
} from "@t3tools/contracts";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import { fromJsonStringPretty, fromLenientJson } from "@t3tools/shared/schemaJson";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import * as ServerConfig from "../config.ts";
import {
  advanceWork,
  cleanupWork,
  configureHierarchy,
  emptySnapshot,
  intakeWork,
  setOccupancy,
  type RoutingResult,
} from "./routingEngine.ts";

export class AgentRoutingError extends Schema.TaggedError<AgentRoutingError>()(
  "AgentRoutingError",
  {
    operation: Schema.String,
    code: Schema.String,
    cause: Schema.optionalKey(Schema.Defect()),
  },
) {
  override get message(): string {
    return `Agent routing ${this.operation} failed (${this.code}).`;
  }
}

export class AgentRouting extends Context.Service<
  AgentRouting,
  {
    readonly snapshot: () => Effect.Effect<RoutingSnapshot, AgentRoutingError>;
    readonly configure: (
      hierarchy: RoutingHierarchy,
    ) => Effect.Effect<RoutingSnapshot, AgentRoutingError>;
    readonly intake: (input: RoutingIntake) => Effect.Effect<RoutingSnapshot, AgentRoutingError>;
    readonly occupancy: (input: {
      readonly builderAgentId?: ThreadAgentId;
      readonly state?: BuilderOccupancyState;
      readonly worktreeCount?: number;
    }) => Effect.Effect<RoutingSnapshot, AgentRoutingError>;
    readonly advance: (input: {
      readonly workId: string;
      readonly event: "builder_handoff" | "tester_fail" | "tester_pass" | "merger_accept";
    }) => Effect.Effect<RoutingSnapshot, AgentRoutingError>;
    readonly cleanup: (workId: string) => Effect.Effect<RoutingSnapshot, AgentRoutingError>;
  }
>()("t3/agentRouting/AgentRouting") {}

const decodeSnapshot = Schema.decodeUnknownEffect(fromLenientJson(RoutingSnapshot));
const encodeSnapshot = Schema.encodeSync(fromJsonStringPretty(RoutingSnapshot));

const refuse = (operation: string, code: RoutingRefusalCode | string, cause?: unknown) =>
  new AgentRoutingError({ operation, code, ...(cause === undefined ? {} : { cause }) });

const fromResult = <A>(operation: string, result: RoutingResult<A>) =>
  result.ok ? Effect.succeed(result.value) : Effect.fail(refuse(operation, result.code));

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const filePath = path.join(config.stateDir, "agent-routing.json");
  const lock = yield* Semaphore.make(1);

  const read = Effect.fn("AgentRouting.read")(function* () {
    const exists = yield* fs
      .exists(filePath)
      .pipe(Effect.mapError((cause) => refuse("read", "io", cause)));
    if (!exists) return emptySnapshot();
    const raw = yield* fs
      .readFileString(filePath)
      .pipe(Effect.mapError((cause) => refuse("read", "io", cause)));
    return yield* decodeSnapshot(raw).pipe(
      Effect.mapError((cause) => refuse("read", "decode", cause)),
    );
  });

  const write = Effect.fn("AgentRouting.write")(function* (snapshot: RoutingSnapshot) {
    yield* writeFileStringAtomically({
      filePath,
      contents: `${encodeSnapshot(snapshot)}\n`,
    }).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.provideService(Path.Path, path),
      Effect.mapError((cause) => refuse("write", "io", cause)),
    );
    return snapshot;
  });

  const mutate = <A>(
    operation: string,
    change: (snapshot: RoutingSnapshot) => RoutingResult<A>,
  ): Effect.Effect<A, AgentRoutingError> =>
    lock.withPermits(1)(
      Effect.gen(function* () {
        const current = yield* read();
        const next = yield* fromResult(operation, change(current));
        return next;
      }),
    );

  const persist = <A extends RoutingSnapshot>(
    operation: string,
    change: (snapshot: RoutingSnapshot) => RoutingResult<A>,
  ) => mutate(operation, change).pipe(Effect.flatMap((snapshot) => write(snapshot)));

  const snapshot = Effect.fn("AgentRouting.snapshot")(function* () {
    return yield* lock.withPermits(1)(read());
  });

  const configure = Effect.fn("AgentRouting.configure")(function* (hierarchy: RoutingHierarchy) {
    return yield* persist("configure", (current) => configureHierarchy(current, hierarchy));
  });

  const intake = Effect.fn("AgentRouting.intake")(function* (input: RoutingIntake) {
    return yield* persist("intake", (current) =>
      intakeWork(current, input, `work-${input.intakeId}`),
    );
  });

  const occupancy = Effect.fn("AgentRouting.occupancy")(function* (input: {
    readonly builderAgentId?: ThreadAgentId;
    readonly state?: BuilderOccupancyState;
    readonly worktreeCount?: number;
  }) {
    const builderAgentId = input.builderAgentId;
    const state = input.state;
    if (builderAgentId === undefined || state === undefined) {
      return yield* snapshot();
    }
    return yield* persist("occupancy", (current) =>
      setOccupancy(current, builderAgentId, state, input.worktreeCount),
    );
  });

  const advance = Effect.fn("AgentRouting.advance")(function* (input: {
    readonly workId: string;
    readonly event: "builder_handoff" | "tester_fail" | "tester_pass" | "merger_accept";
  }) {
    return yield* persist("advance", (current) => advanceWork(current, input.workId, input.event));
  });

  const cleanup = Effect.fn("AgentRouting.cleanup")(function* (workId: string) {
    return yield* persist("cleanup", (current) => cleanupWork(current, workId));
  });

  return AgentRouting.of({ snapshot, configure, intake, occupancy, advance, cleanup });
});

export const layer = Layer.effect(AgentRouting, make);
