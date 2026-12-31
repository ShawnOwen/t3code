# Tasks: 003-agent-ui-filters-lineage

## Phase 1 - helpers

- [x] **T001** [P] [US1] Add persona, type, session-kind, and route helpers — `apps/web/src/threadAgents.ts`
- [x] **T002** [US2] Extend filter matching for tasks and durable running — `apps/web/src/threadAgents.ts`
- [x] **T003** [US1] Unit tests for helpers and filters — `apps/web/src/threadAgents.test.ts`

## Phase 2 - sidebar

- [x] **T004** [US1] Persona, routing ID, type badge on rows — `apps/web/src/components/sidebar/ThreadAgentBadge.tsx`
- [x] **T005** [US2] Agent/Task/Durable in filter menus — `SidebarAgentFilter.tsx`, `Sidebar.tsx`
- [x] **T006** [US5] Task done checkbox; no settle on durable mains — `SidebarThreadRow.tsx`

## Phase 3 - convert and lineage

- [x] **T007** [US3] Convert to agent beside Move to project — `threadActionMenu.logic.ts`
- [x] **T008** [US3] Pin then open setup; no pi-agent approve — `useThreadActionMenu.ts`, `useThreadAgentActions.ts`, `Sidebar.tsx`
- [x] **T009** [US4] Routing lineage with missing-target labels — `ThreadRelationshipsControl.tsx`
- [x] **T010** [US4] Keep lineage on the details customization list — `threadDetailsItems.ts`

## Phase 4 - polish

- [x] **T011** [P] i18n generate and user docs — `docs/user/thread-sidebar.md`
- [x] **T012** Record mobile N/A — `specs/003-agent-ui-filters-lineage/plan.md`
- [x] **T013** Tests and `vp run check:changed`

## Mapping

| AC                       | Tasks          |
| ------------------------ | -------------- |
| SC-001 / FR-001 / FR-002 | T001 T003 T004 |
| SC-002 / FR-003 / FR-004 | T002 T005      |
| SC-003 / FR-005 / FR-006 | T007 T008      |
| SC-004 / FR-007          | T009 T010      |
| SC-005 / FR-008          | T006           |
| FR-009                   | T011           |
| FR-010                   | T012           |
