import {
  DEFAULT_ROUTING_CAPS,
  type AgentRoutingType,
  type BuilderOccupancy,
  type RoutingHierarchy,
  type RoutingIntake,
  type RoutingNode,
  type RoutingRefusalCode,
  type RoutingSnapshot,
  type RoutingWorkItem,
  type ThreadAgentId,
} from "@t3tools/contracts";

export type RoutingResult<A> =
  | { readonly ok: true; readonly value: A }
  | { readonly ok: false; readonly code: RoutingRefusalCode; readonly message: string };

const refuse = (code: RoutingRefusalCode, message: string): RoutingResult<never> => ({
  ok: false,
  code,
  message,
});

const ok = <A>(value: A): RoutingResult<A> => ({ ok: true, value });

export const emptySnapshot = (): RoutingSnapshot => ({
  hierarchy: null,
  occupancy: {},
  workItems: [],
});

const nodeById = (hierarchy: RoutingHierarchy, agentId: string): RoutingNode | undefined =>
  hierarchy.nodes.find((node) => node.agentId === agentId);

const nodesOfType = (hierarchy: RoutingHierarchy, type: AgentRoutingType) =>
  hierarchy.nodes.filter((node) => node.type === type);

const openWork = (snapshot: RoutingSnapshot) =>
  snapshot.workItems.filter((item) => item.state !== "complete");

function validateHierarchy(hierarchy: RoutingHierarchy): RoutingResult<RoutingHierarchy> {
  const ids = new Set(hierarchy.nodes.map((node) => node.agentId));
  if (ids.size !== hierarchy.nodes.length) {
    return refuse("broken_link", "Each routing node must name a distinct agent.");
  }
  const prime = nodeById(hierarchy, hierarchy.primeAgentId);
  if (prime === undefined) {
    return refuse("broken_link", "Prime must be one of the configured routing nodes.");
  }
  if (prime.type !== "router" && prime.type !== "orchestrator") {
    return refuse("broken_link", "Prime must be a router or an orchestrator.");
  }
  if (nodesOfType(hierarchy, "builder").length === 0) {
    return refuse("broken_link", "The chain needs at least one builder.");
  }
  if (nodesOfType(hierarchy, "tester").length === 0) {
    return refuse("broken_link", "The chain needs at least one tester.");
  }
  if (nodesOfType(hierarchy, "merger").length === 0) {
    return refuse("broken_link", "The chain needs at least one merger.");
  }
  if (
    nodesOfType(hierarchy, "router").length === 0 &&
    nodesOfType(hierarchy, "orchestrator").length === 0
  ) {
    return refuse("broken_link", "The chain needs a router or an orchestrator.");
  }

  for (const node of hierarchy.nodes) {
    for (const linked of [...node.upstream, ...node.downstream]) {
      if (linked === node.agentId) {
        return refuse("broken_link", `Agent "${node.agentId}" cannot link to itself.`);
      }
      if (!ids.has(linked)) {
        return refuse("broken_link", `Agent "${node.agentId}" links to missing agent "${linked}".`);
      }
    }
    if (node.type === "builder") {
      const testers = node.downstream.filter((id) => nodeById(hierarchy, id)?.type === "tester");
      if (testers.length === 0) {
        return refuse("broken_link", `Builder "${node.agentId}" has no tester downstream.`);
      }
    }
    if (node.type === "tester") {
      const builders = node.downstream.filter((id) => nodeById(hierarchy, id)?.type === "builder");
      const mergers = node.downstream.filter((id) => nodeById(hierarchy, id)?.type === "merger");
      if (builders.length === 0 || mergers.length === 0) {
        return refuse(
          "broken_link",
          `Tester "${node.agentId}" must loop to a builder and hand off to a merger.`,
        );
      }
    }
    if (node.type === "merger") {
      const testers = node.upstream.filter((id) => nodeById(hierarchy, id)?.type === "tester");
      if (testers.length === 0) {
        return refuse("broken_link", `Merger "${node.agentId}" must receive work from a tester.`);
      }
    }
  }

  return ok({
    ...hierarchy,
    maxConcurrentJobs: hierarchy.maxConcurrentJobs || DEFAULT_ROUTING_CAPS.maxConcurrentJobs,
    maxWorktrees: hierarchy.maxWorktrees || DEFAULT_ROUTING_CAPS.maxWorktrees,
  });
}

const firstHop = (hierarchy: RoutingHierarchy): RoutingNode | undefined => {
  const prime = nodeById(hierarchy, hierarchy.primeAgentId);
  if (prime === undefined) return undefined;
  const router = prime.downstream
    .map((id) => nodeById(hierarchy, id))
    .find((node) => node?.type === "router");
  if (router !== undefined) return router;
  if (prime.type === "orchestrator" || prime.type === "router") return prime;
  return prime.downstream
    .map((id) => nodeById(hierarchy, id))
    .find((node) => node?.type === "orchestrator");
};

const vacantBuilder = (
  hierarchy: RoutingHierarchy,
  from: RoutingNode,
  occupancy: RoutingSnapshot["occupancy"],
): RoutingNode | undefined => {
  const direct = from.downstream
    .map((id) => nodeById(hierarchy, id))
    .find((node) => node?.type === "builder" && occupancy[node.agentId]?.state !== "busy");
  if (direct !== undefined) return direct;
  for (const nextId of from.downstream) {
    const next = nodeById(hierarchy, nextId);
    if (next?.type !== "orchestrator" && next?.type !== "router") continue;
    const builder = next.downstream
      .map((id) => nodeById(hierarchy, id))
      .find((node) => node?.type === "builder" && occupancy[node.agentId]?.state !== "busy");
    if (builder !== undefined) return builder;
  }
  return nodesOfType(hierarchy, "builder").find(
    (node) => occupancy[node.agentId]?.state !== "busy",
  );
};

const occupancyFor = (
  hierarchy: RoutingHierarchy,
  current: RoutingSnapshot["occupancy"],
): Record<string, BuilderOccupancy> => {
  const next: Record<string, BuilderOccupancy> = { ...current };
  for (const builder of nodesOfType(hierarchy, "builder")) {
    next[builder.agentId] ??= {
      builderAgentId: builder.agentId,
      state: "vacant",
      workId: null,
      worktreeCount: 0,
    };
  }
  return next;
};

export function configureHierarchy(
  snapshot: RoutingSnapshot,
  hierarchy: RoutingHierarchy,
): RoutingResult<RoutingSnapshot> {
  if (openWork(snapshot).length > 0) {
    return refuse("reconfigure_blocked", "Finish or clean up open work before changing the chain.");
  }
  const valid = validateHierarchy(hierarchy);
  if (!valid.ok) return valid;
  return ok({
    hierarchy: valid.value,
    occupancy: occupancyFor(valid.value, {}),
    workItems: snapshot.workItems.filter((item) => item.state === "complete"),
  });
}

export function intakeWork(
  snapshot: RoutingSnapshot,
  intake: RoutingIntake,
  workId: string,
): RoutingResult<RoutingSnapshot> {
  if (snapshot.hierarchy === null) {
    return refuse("hierarchy_missing", "Configure the routing chain before intake.");
  }
  const hierarchy = snapshot.hierarchy;
  if (intake.entryAgentId !== hierarchy.primeAgentId) {
    return refuse("prime_required", "All intake enters through Prime.");
  }
  const hop = firstHop(hierarchy);
  if (hop === undefined) {
    return refuse("broken_link", "Prime has no router or orchestrator hop.");
  }
  const occupancy = occupancyFor(hierarchy, snapshot.occupancy);
  const builder = vacantBuilder(hierarchy, hop, occupancy);
  if (builder === undefined) {
    return refuse("builder_busy", "Every builder is busy. No new work while occupancy is red.");
  }
  const current = occupancy[builder.agentId]!;
  const worktreeCount = intake.worktreeCount ?? current.worktreeCount;
  if (worktreeCount > hierarchy.maxWorktrees) {
    return refuse(
      "resource_cap",
      `Builder "${builder.agentId}" is over the worktree cap of ${hierarchy.maxWorktrees}.`,
    );
  }
  const busyJobs = snapshot.workItems.filter(
    (item) => item.builderAgentId === builder.agentId && item.state !== "complete",
  ).length;
  if (busyJobs >= hierarchy.maxConcurrentJobs) {
    return refuse("builder_busy", `Builder "${builder.agentId}" is at its concurrent job cap.`);
  }

  const prime = nodeById(hierarchy, hierarchy.primeAgentId)!;
  const item: RoutingWorkItem = {
    id: workId,
    intakeId: intake.intakeId,
    entryAgentId: intake.entryAgentId,
    classification: intake.classification,
    tags: intake.tags,
    state: "building",
    currentAgentId: builder.agentId,
    builderAgentId: builder.agentId,
    history: [
      { agentId: prime.agentId, type: prime.type, state: "intake" },
      { agentId: prime.agentId, type: prime.type, state: "classified" },
      { agentId: hop.agentId, type: hop.type, state: "routed" },
      { agentId: builder.agentId, type: "builder", state: "building" },
    ],
    ephemeralTaskIds: [...(intake.ephemeralTaskIds ?? [])],
    staging: false,
  };

  return ok({
    hierarchy,
    occupancy: {
      ...occupancy,
      [builder.agentId]: {
        builderAgentId: builder.agentId,
        state: "busy",
        workId: item.id,
        worktreeCount,
      },
    },
    workItems: [...snapshot.workItems, item],
  });
}

const replaceItem = (
  snapshot: RoutingSnapshot,
  item: RoutingWorkItem,
  occupancy: RoutingSnapshot["occupancy"],
): RoutingSnapshot => ({
  ...snapshot,
  occupancy,
  workItems: snapshot.workItems.map((candidate) => (candidate.id === item.id ? item : candidate)),
});

const requireWork = (snapshot: RoutingSnapshot, workId: string): RoutingResult<RoutingWorkItem> => {
  const item = snapshot.workItems.find((candidate) => candidate.id === workId);
  return item === undefined
    ? refuse("unknown_work", `There is no work item "${workId}".`)
    : ok(item);
};

export function advanceWork(
  snapshot: RoutingSnapshot,
  workId: string,
  event: "builder_handoff" | "tester_fail" | "tester_pass" | "merger_accept",
): RoutingResult<RoutingSnapshot> {
  if (snapshot.hierarchy === null) {
    return refuse("hierarchy_missing", "Configure the routing chain before advancing work.");
  }
  const found = requireWork(snapshot, workId);
  if (!found.ok) return found;
  const item = found.value;
  const hierarchy = snapshot.hierarchy;
  const builder =
    item.builderAgentId === null ? undefined : nodeById(hierarchy, item.builderAgentId);
  if (builder === undefined) {
    return refuse("broken_link", "The work item has no builder.");
  }

  if (event === "builder_handoff") {
    if (item.state !== "building") {
      return refuse("invalid_request", "Only building work can hand off to the tester.");
    }
    const testerId = builder.downstream.find((id) => nodeById(hierarchy, id)?.type === "tester");
    const tester = testerId === undefined ? undefined : nodeById(hierarchy, testerId);
    if (tester === undefined) {
      return refuse("broken_link", "The builder has no tester.");
    }
    return ok(
      replaceItem(
        snapshot,
        {
          ...item,
          state: "testing",
          currentAgentId: tester.agentId,
          staging: true,
          history: [...item.history, { agentId: tester.agentId, type: "tester", state: "testing" }],
        },
        snapshot.occupancy,
      ),
    );
  }

  if (event === "tester_fail") {
    if (item.state !== "testing") {
      return refuse("invalid_request", "Only testing work can return to the builder.");
    }
    return ok(
      replaceItem(
        snapshot,
        {
          ...item,
          state: "building",
          currentAgentId: builder.agentId,
          staging: false,
          history: [
            ...item.history,
            { agentId: builder.agentId, type: "builder", state: "building" },
          ],
        },
        snapshot.occupancy,
      ),
    );
  }

  if (event === "tester_pass") {
    if (item.state !== "testing") {
      return refuse("invalid_request", "Only testing work can pass to the merger.");
    }
    const tester = nodeById(hierarchy, item.currentAgentId);
    const mergerId = tester?.downstream.find((id) => nodeById(hierarchy, id)?.type === "merger");
    const merger = mergerId === undefined ? undefined : nodeById(hierarchy, mergerId);
    if (merger === undefined) {
      return refuse("broken_link", "The tester has no merger.");
    }
    return ok(
      replaceItem(
        snapshot,
        {
          ...item,
          state: "merging",
          currentAgentId: merger.agentId,
          staging: true,
          history: [...item.history, { agentId: merger.agentId, type: "merger", state: "merging" }],
        },
        snapshot.occupancy,
      ),
    );
  }

  if (item.state !== "merging") {
    return refuse("merger_requires_tester", "The merger accepts work only from the tester.");
  }
  const merger = nodeById(hierarchy, item.currentAgentId);
  if (merger?.type !== "merger") {
    return refuse("merger_requires_tester", "The merger accepts work only from the tester.");
  }
  return ok(
    replaceItem(
      snapshot,
      {
        ...item,
        state: "cleanup",
        history: [...item.history, { agentId: merger.agentId, type: "merger", state: "cleanup" }],
      },
      snapshot.occupancy,
    ),
  );
}

export function cleanupWork(
  snapshot: RoutingSnapshot,
  workId: string,
): RoutingResult<RoutingSnapshot> {
  if (snapshot.hierarchy === null) {
    return refuse("hierarchy_missing", "Configure the routing chain before cleanup.");
  }
  const found = requireWork(snapshot, workId);
  if (!found.ok) return found;
  const item = found.value;
  if (item.state !== "cleanup") {
    return refuse("cleanup_requires_merge", "Cleanup starts only after the merger accepts.");
  }
  const hierarchy = snapshot.hierarchy;
  const prime = nodeById(hierarchy, hierarchy.primeAgentId);
  if (prime === undefined) {
    return refuse("broken_link", "Prime is missing from the chain.");
  }
  const builderId = item.builderAgentId;
  const occupancy = { ...snapshot.occupancy };
  if (builderId !== null && occupancy[builderId] !== undefined) {
    occupancy[builderId] = {
      ...occupancy[builderId],
      state: "vacant",
      workId: null,
    };
  }
  return ok(
    replaceItem(
      snapshot,
      {
        ...item,
        state: "complete",
        currentAgentId: prime.agentId,
        staging: false,
        history: [...item.history, { agentId: prime.agentId, type: prime.type, state: "complete" }],
      },
      occupancy,
    ),
  );
}

export function setOccupancy(
  snapshot: RoutingSnapshot,
  builderAgentId: ThreadAgentId,
  state: "vacant" | "busy",
  worktreeCount?: number,
): RoutingResult<RoutingSnapshot> {
  if (snapshot.hierarchy === null) {
    return refuse("hierarchy_missing", "Configure the routing chain before occupancy changes.");
  }
  const builder = nodeById(snapshot.hierarchy, builderAgentId);
  if (builder?.type !== "builder") {
    return refuse("unknown_builder", `There is no builder "${builderAgentId}".`);
  }
  const occupancy = occupancyFor(snapshot.hierarchy, snapshot.occupancy);
  const current = occupancy[builderAgentId]!;
  if (state === "vacant") {
    const open = snapshot.workItems.some(
      (item) => item.builderAgentId === builderAgentId && item.state !== "complete",
    );
    if (open) {
      return refuse("builder_busy", "Cleanup must finish before the builder can go vacant.");
    }
  }
  if (state === "busy" && current.state === "busy") {
    return refuse("builder_busy", `Builder "${builderAgentId}" is already busy.`);
  }
  const nextCount = worktreeCount ?? current.worktreeCount;
  if (nextCount > snapshot.hierarchy.maxWorktrees) {
    return refuse(
      "resource_cap",
      `Builder "${builderAgentId}" is over the worktree cap of ${snapshot.hierarchy.maxWorktrees}.`,
    );
  }
  return ok({
    ...snapshot,
    occupancy: {
      ...occupancy,
      [builderAgentId]: {
        builderAgentId,
        state,
        workId: state === "vacant" ? null : current.workId,
        worktreeCount: nextCount,
      },
    },
  });
}
