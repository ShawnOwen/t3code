import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ThreadAgentId } from "./threadAgent.ts";

/** Portable Equa Suite routing types. One durable agent holds one type. */
export const AgentRoutingType = Schema.Literals([
  "router",
  "orchestrator",
  "builder",
  "tester",
  "merger",
]);
export type AgentRoutingType = typeof AgentRoutingType.Type;

export const BuilderOccupancyState = Schema.Literals(["vacant", "busy"]);
export type BuilderOccupancyState = typeof BuilderOccupancyState.Type;

export const RoutingWorkState = Schema.Literals([
  "intake",
  "classified",
  "routed",
  "building",
  "testing",
  "merging",
  "cleanup",
  "complete",
]);
export type RoutingWorkState = typeof RoutingWorkState.Type;

export const RoutingRefusalCode = Schema.Literals([
  "prime_required",
  "broken_link",
  "builder_busy",
  "resource_cap",
  "merger_requires_tester",
  "cleanup_requires_merge",
  "hierarchy_missing",
  "reconfigure_blocked",
  "invalid_request",
  "unknown_work",
  "unknown_builder",
]);
export type RoutingRefusalCode = typeof RoutingRefusalCode.Type;

const routingText = (maxLength: number) =>
  TrimmedNonEmptyString.check(Schema.isMaxLength(maxLength));

export const RoutingNode = Schema.Struct({
  agentId: ThreadAgentId,
  type: AgentRoutingType,
  upstream: Schema.Array(ThreadAgentId).check(Schema.isMaxLength(50)),
  downstream: Schema.Array(ThreadAgentId).check(Schema.isMaxLength(50)),
});
export type RoutingNode = typeof RoutingNode.Type;

export const RoutingHierarchy = Schema.Struct({
  primeAgentId: ThreadAgentId,
  nodes: Schema.Array(RoutingNode).check(Schema.isMaxLength(100)),
  maxConcurrentJobs: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  maxWorktrees: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
});
export type RoutingHierarchy = typeof RoutingHierarchy.Type;

export const BuilderOccupancy = Schema.Struct({
  builderAgentId: ThreadAgentId,
  state: BuilderOccupancyState,
  workId: Schema.NullOr(TrimmedNonEmptyString),
  worktreeCount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});
export type BuilderOccupancy = typeof BuilderOccupancy.Type;

export const RoutingHop = Schema.Struct({
  agentId: ThreadAgentId,
  type: AgentRoutingType,
  state: RoutingWorkState,
});
export type RoutingHop = typeof RoutingHop.Type;

export const RoutingWorkItem = Schema.Struct({
  id: TrimmedNonEmptyString,
  intakeId: TrimmedNonEmptyString,
  entryAgentId: ThreadAgentId,
  classification: routingText(200),
  tags: Schema.Array(routingText(80)).check(Schema.isMaxLength(50)),
  state: RoutingWorkState,
  currentAgentId: ThreadAgentId,
  builderAgentId: Schema.NullOr(ThreadAgentId),
  history: Schema.Array(RoutingHop).check(Schema.isMaxLength(100)),
  ephemeralTaskIds: Schema.Array(TrimmedNonEmptyString).check(Schema.isMaxLength(100)),
  staging: Schema.Boolean,
});
export type RoutingWorkItem = typeof RoutingWorkItem.Type;

export const RoutingSnapshot = Schema.Struct({
  hierarchy: Schema.NullOr(RoutingHierarchy),
  occupancy: Schema.Record(Schema.String, BuilderOccupancy),
  workItems: Schema.Array(RoutingWorkItem),
});
export type RoutingSnapshot = typeof RoutingSnapshot.Type;

export const RoutingIntake = Schema.Struct({
  intakeId: TrimmedNonEmptyString,
  entryAgentId: ThreadAgentId,
  classification: routingText(200),
  tags: Schema.Array(routingText(80)).check(Schema.isMaxLength(50)),
  worktreeCount: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  ephemeralTaskIds: Schema.optionalKey(
    Schema.Array(TrimmedNonEmptyString).check(Schema.isMaxLength(100)),
  ),
});
export type RoutingIntake = typeof RoutingIntake.Type;

export const DEFAULT_ROUTING_CAPS = {
  maxConcurrentJobs: 1,
  maxWorktrees: 1,
} as const;
