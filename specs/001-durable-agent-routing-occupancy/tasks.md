# Tasks: durable-agent routing occupancy

**Input**: Design documents from `/specs/001-durable-agent-routing-occupancy/`
**Prerequisites**: plan.md, spec.md, data-model.md, contracts/

## Phase 1: Setup

- [x] T001 Create spec directory and origin research — `specs/001-durable-agent-routing-occupancy/`
- [x] T002 [P] Write portable JSON schema — `specs/001-durable-agent-routing-occupancy/contracts/agent-routing.schema.json`

## Phase 2: Foundational

- [x] T003 Add routing contract schemas — `packages/contracts/src/agentRouting.ts`
- [x] T004 Export contract and capability — `packages/contracts/src/index.ts`, `packages/contracts/src/environment.ts`
- [x] T005 Implement pure routing engine — `apps/server/src/agentRouting/routingEngine.ts`
- [x] T006 Engine tests for Prime, broken links, occupancy, tester loop, merger, cleanup, caps — `apps/server/src/agentRouting/routingEngine.test.ts`

## Phase 3: User Story 1 - Prime intake (P1)

- [x] T007 [US1] Persist hierarchy and refuse non-Prime intake — `apps/server/src/agentRouting/AgentRouting.ts`
- [x] T008 [US1] MCP `configure`, `intake`, `snapshot` — `apps/server/src/mcp/toolkits/thread/tools.ts`, `handlers.ts`

## Phase 4: User Story 2 - Occupancy (P1)

- [x] T009 [US2] Occupancy snapshot and busy refusal — `apps/server/src/agentRouting/routingEngine.ts`
- [x] T010 [US2] Service tests for persist/reload occupancy — `apps/server/src/agentRouting/AgentRouting.test.ts`

## Phase 5: User Story 3 - Tester, merger, cleanup (P2)

- [x] T011 [US3] Advance and cleanup transitions — `apps/server/src/agentRouting/routingEngine.ts`
- [x] T012 [US3] MCP `advance` and `cleanup` — `apps/server/src/mcp/toolkits/thread/handlers.ts`

## Phase 6: User Story 4 - Caps and port (P3)

- [x] T013 [US4] Resource cap refusal — `apps/server/src/agentRouting/routingEngine.ts`
- [x] T014 [US4] Tool presentation — `packages/shared/src/t3McpToolPresentation.ts`

## Phase 7: Polish

- [x] T015 Wire service into production layer — `apps/server/src/orchestration-v2/runtimeLayer.ts`
- [x] T016 MCP snapshot test — `apps/server/src/mcp/toolkits/core.test.ts`
- [x] T017 Run focused tests and `vp run check:changed`

## Dependencies

T003 blocks T005. T005 blocks T006–T013. T007 blocks T008. T015 blocks T016.

## Acceptance mapping

| AC / FR                  | Tasks      |
| ------------------------ | ---------- |
| US1 / FR-001–005         | T005–T008  |
| US2 / FR-006–008, FR-015 | T009–T010  |
| US3 / FR-010–013         | T011–T012  |
| US4 / FR-009, FR-016     | T013–T014  |
| FR-014                   | T007, T010 |
