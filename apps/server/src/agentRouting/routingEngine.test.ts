import { describe, expect, it } from "vite-plus/test";
import { ThreadAgentId, type RoutingHierarchy, type RoutingSnapshot } from "@t3tools/contracts";

import {
  advanceWork,
  cleanupWork,
  configureHierarchy,
  emptySnapshot,
  intakeWork,
  setOccupancy,
} from "./routingEngine.ts";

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
      downstream: [id("router")],
    },
    {
      agentId: id("router"),
      type: "router",
      upstream: [id("prime")],
      downstream: [id("orchestrator")],
    },
    {
      agentId: id("orchestrator"),
      type: "orchestrator",
      upstream: [id("router")],
      downstream: [id("builder")],
    },
    {
      agentId: id("builder"),
      type: "builder",
      upstream: [id("orchestrator")],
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

const configured = (): RoutingSnapshot => {
  const result = configureHierarchy(emptySnapshot(), hierarchy);
  if (!result.ok) throw new Error(result.message);
  return result.value;
};

describe("routingEngine", () => {
  it("refuses a chain with a missing tester link", () => {
    const broken = {
      ...hierarchy,
      nodes: hierarchy.nodes.map((node) =>
        node.agentId === "builder" ? { ...node, downstream: [] } : node,
      ),
    } satisfies RoutingHierarchy;
    const result = configureHierarchy(emptySnapshot(), broken);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("broken_link");
  });

  it("refuses intake that does not enter through Prime", () => {
    const result = intakeWork(
      configured(),
      {
        intakeId: "in-1",
        entryAgentId: id("builder"),
        classification: "bug",
        tags: ["routing"],
      },
      "work-1",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("prime_required");
  });

  it("assigns Prime intake to a vacant builder and marks occupancy busy", () => {
    const result = intakeWork(
      configured(),
      {
        intakeId: "in-1",
        entryAgentId: id("prime"),
        classification: "bug",
        tags: ["routing"],
      },
      "work-1",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.occupancy.builder?.state).toBe("busy");
    expect(result.value.workItems[0]?.state).toBe("building");
    expect(result.value.workItems[0]?.history.map((hop) => hop.state)).toEqual([
      "intake",
      "classified",
      "routed",
      "building",
    ]);
  });

  it("refuses a second assignment while the builder is busy", () => {
    const first = intakeWork(
      configured(),
      {
        intakeId: "in-1",
        entryAgentId: id("prime"),
        classification: "bug",
        tags: [],
      },
      "work-1",
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = intakeWork(
      first.value,
      {
        intakeId: "in-2",
        entryAgentId: id("prime"),
        classification: "bug",
        tags: [],
      },
      "work-2",
    );
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.code).toBe("builder_busy");
  });

  it("refuses intake over the worktree cap", () => {
    const result = intakeWork(
      configured(),
      {
        intakeId: "in-1",
        entryAgentId: id("prime"),
        classification: "bug",
        tags: [],
        worktreeCount: 2,
      },
      "work-1",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("resource_cap");
  });

  it("loops tester failure back to the builder, then merger, then cleanup to vacant", () => {
    const started = intakeWork(
      configured(),
      {
        intakeId: "in-1",
        entryAgentId: id("prime"),
        classification: "bug",
        tags: [],
      },
      "work-1",
    );
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const testing = advanceWork(started.value, "work-1", "builder_handoff");
    expect(testing.ok).toBe(true);
    if (!testing.ok) return;
    expect(testing.value.workItems[0]?.staging).toBe(true);

    const failed = advanceWork(testing.value, "work-1", "tester_fail");
    expect(failed.ok).toBe(true);
    if (!failed.ok) return;
    expect(failed.value.workItems[0]?.state).toBe("building");
    expect(failed.value.occupancy.builder?.state).toBe("busy");

    const testingAgain = advanceWork(failed.value, "work-1", "builder_handoff");
    expect(testingAgain.ok).toBe(true);
    if (!testingAgain.ok) return;
    const merging = advanceWork(testingAgain.value, "work-1", "tester_pass");
    expect(merging.ok).toBe(true);
    if (!merging.ok) return;

    const skip = advanceWork(started.value, "work-1", "merger_accept");
    expect(skip.ok).toBe(false);
    if (!skip.ok) expect(skip.code).toBe("merger_requires_tester");

    const cleanup = advanceWork(merging.value, "work-1", "merger_accept");
    expect(cleanup.ok).toBe(true);
    if (!cleanup.ok) return;
    const done = cleanupWork(cleanup.value, "work-1");
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.value.workItems[0]?.state).toBe("complete");
    expect(done.value.workItems[0]?.currentAgentId).toBe("prime");
    expect(done.value.workItems[0]?.intakeId).toBe("in-1");
    expect(done.value.occupancy.builder?.state).toBe("vacant");
  });

  it("refuses vacant occupancy while work is still open", () => {
    const started = intakeWork(
      configured(),
      {
        intakeId: "in-1",
        entryAgentId: id("prime"),
        classification: "bug",
        tags: [],
      },
      "work-1",
    );
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const vacant = setOccupancy(started.value, id("builder"), "vacant");
    expect(vacant.ok).toBe(false);
    if (!vacant.ok) expect(vacant.code).toBe("builder_busy");
  });
});
