import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ThreadAgentId, type RoutingHierarchy } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerConfig from "../config.ts";
import * as AgentRouting from "./AgentRouting.ts";

const id = (value: string) => ThreadAgentId.make(value);

const hierarchy = {
  primeAgentId: id("prime"),
  maxConcurrentJobs: 1,
  maxWorktrees: 1,
  nodes: [
    {
      agentId: id("prime"),
      type: "orchestrator",
      upstream: [],
      downstream: [id("builder")],
    },
    {
      agentId: id("builder"),
      type: "builder",
      upstream: [id("prime")],
      downstream: [id("tester")],
    },
    {
      agentId: id("tester"),
      type: "tester",
      upstream: [id("builder")],
      downstream: [id("builder"), id("merger")],
    },
    {
      agentId: id("merger"),
      type: "merger",
      upstream: [id("tester")],
      downstream: [id("prime")],
    },
  ],
} satisfies RoutingHierarchy;

const layer = AgentRouting.layer.pipe(
  Layer.provideMerge(
    ServerConfig.layerTest(process.cwd(), { prefix: "t3-agent-routing-" }).pipe(
      Layer.provide(NodeServices.layer),
    ),
  ),
  Layer.provide(NodeServices.layer),
);

it.effect("persists occupancy across a new service read", () =>
  Effect.gen(function* () {
    const routing = yield* AgentRouting.AgentRouting;
    yield* routing.configure(hierarchy);
    const assigned = yield* routing.intake({
      intakeId: "in-1",
      entryAgentId: id("prime"),
      classification: "bug",
      tags: ["routing"],
    });
    assert.strictEqual(assigned.occupancy.builder?.state, "busy");

    const reloaded = yield* routing.snapshot();
    assert.strictEqual(reloaded.occupancy.builder?.state, "busy");
    assert.strictEqual(reloaded.workItems[0]?.intakeId, "in-1");

    yield* routing.advance({ workId: "work-in-1", event: "builder_handoff" });
    yield* routing.advance({ workId: "work-in-1", event: "tester_pass" });
    yield* routing.advance({ workId: "work-in-1", event: "merger_accept" });
    const done = yield* routing.cleanup("work-in-1");
    assert.strictEqual(done.occupancy.builder?.state, "vacant");
    assert.strictEqual(done.workItems[0]?.state, "complete");
  }).pipe(Effect.provide(layer)),
);
