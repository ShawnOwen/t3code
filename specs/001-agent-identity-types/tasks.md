# Tasks: Durable agent identity and five types

**Input**: Design documents from `/specs/001-agent-identity-types/`

## Phase 1: Contract

- [x] **T001** [US1] Add ThreadAgentType, required write type, optional stored type, repos — `packages/contracts/src/threadAgent.ts`
- [x] **T002** [US2] Change threadAgentTitle to persona name; keep legacy AGENT_ helper — `packages/contracts/src/threadAgent.ts`
- [x] **T003** [P] [US5] Contract tests for write/read/title — `packages/contracts/src/threadAgent.test.ts`

## Phase 2: Server

- [x] **T004** [US2] Retitle on setup/rename and when title is still legacy AGENT_ form — `apps/server/src/orchestration-v2/ThreadAgents.ts`
- [x] **T005** [US1] Include type in provider instructions — `apps/server/src/orchestration-v2/ThreadAgents.ts`
- [x] **T006** [P] [US1] Update server fixtures and title assertions — `apps/server/src/orchestration-v2/ThreadAgents.test.ts`

## Phase 3: Setup UI and MCP

- [x] **T007** [US1] Force type in setup form; show routing ID; persist repos default — `apps/web/src/components/ThreadAgentDialog.tsx`
- [x] **T008** [US5] t3_agent profile fields pick up type and repos via ThreadAgentMain — `apps/server/src/mcp/toolkits/thread/tools.ts`
- [x] **T009** [P] [US3] Keep AGENT_ not-set-up parsing tests — `apps/web/src/threadAgents.test.ts`

## Phase 4: Docs and fixtures

- [x] **T010** [P] Update remaining ThreadAgentMain fixtures — tests listed in plan.md
- [x] **T011** [US2] Document persona titles and required type — `docs/user/thread-sidebar.md`
- [x] **T012** Run targeted tests and i18n generate

## Dependencies

T001 blocks T002-T012. T003 can follow T001. T007 depends on T001.

## Acceptance mapping

| AC     | Tasks          |
| ------ | -------------- |
| SC-001 | T001 T003 T007 |
| SC-002 | T001 T003 T008 |
| SC-003 | T002 T004 T006 |
| SC-004 | T001 T003      |
| SC-005 | T009           |
| SC-006 | T004 T006      |
| SC-007 | T012           |
