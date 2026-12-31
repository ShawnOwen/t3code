# Tasks: 002-session-lifecycle-tasks

## Phase 1: Contracts

- [x] **T001** [US1] Add lifecycle classification helpers — `packages/contracts/src/threadLifecycle.ts`
- [x] **T002** [US2] Add optional `taskDoneAt` and `definitionOfDone` plus `thread.task.complete` — `packages/contracts/src/orchestrationV2.ts`
- [x] **T003** [US4] Default archive confirmation to true — `packages/contracts/src/settings.ts`

## Phase 2: Server

- [x] **T004** [US1] Refuse `thread.task.complete` on agent mains — `apps/server/src/orchestration-v2/ThreadAgents.ts`
- [x] **T005** [US3] Apply complete as done + settle + archive; unarchive reopens — `apps/server/src/orchestration-v2/Orchestrator.ts`
- [x] **T006** [US3] Persist task fields on projection and shell — `apps/server/src/orchestration-v2/ProjectionStore.ts`
- [x] **T007** [US5] Convert/remove clear done and keep never-settle — `apps/server/src/orchestration-v2/ThreadAgents.ts`
- [x] **T008** [US1] Tests for refusal, done, snooze-not-done, convert/remove — `apps/server/src/orchestration-v2/ThreadAgents.test.ts`

## Phase 3: Clients

- [x] **T009** [US3] Client-runtime complete command — `packages/client-runtime/src/operations/commands.ts`
- [x] **T010** [US2] Web done action and hide settle/done on agent mains — `apps/web/src/components/threadActionMenu.logic.ts`
- [x] **T011** [US4] Always confirm archive on web — `apps/web/src/hooks/useThreadActionMenu.ts`
- [x] **T012** [US4] Always confirm archive on mobile — `apps/mobile/src/features/home/useThreadListActions.ts`
- [x] **T013** [US2] Sidebar done checkbox for tasks — `apps/web/src/components/sidebar/SidebarThreadRow.tsx`
- [x] **T014** [P] Menu logic tests — `apps/web/src/components/threadActionMenu.logic.test.ts`

## Phase 4: Docs and port

- [x] **T015** [US2] Update user sidebar lifecycle docs — `docs/user/thread-sidebar.md`
- [x] **T016** [FR-012] Equa invariants already in `equa-port.md`

## Dependencies

T001 → T002 → T004 → T005 → T006
T002 → T009 → T010 → T013
T003 → T011 → T012
T008 after T004–T007
T014 after T010

## Acceptance mapping

- SC-001: T004 T008
- SC-002: T001 T010 T014
- SC-003: T005 T008
- SC-004: T005 T008
- SC-005: T011 T012
- SC-006: T007 T008
- SC-007: T016
