# Implementation Plan: 002-session-lifecycle-tasks

## Technical Context

- Language: TypeScript
- Contracts: Effect Schema in `packages/contracts`
- Server: orchestration-v2 commands and projections
- Clients: web/desktop React, mobile React Native, shared client-runtime commands
- Testing: `vp test run <files>`
- Package manager: `vp` / pnpm

## Constitution Check

- Server authority: PASS — refusals stay in Orchestrator / ThreadAgents
- Contracts first: PASS
- Multi-surface: PASS — web and mobile confirmation and done
- Performance: PASS — optional fields omitted when unused
- Test-first: PASS — ThreadAgents and menu logic tests

## Project Structure

See Files Modified.

## Implementation

1. Add optional task fields and `thread.task.complete` to contracts
2. Classify threads and refuse complete on agent mains
3. Apply complete as done + settle + archive; unarchive reopens
4. Convert/remove clear done and keep never-settle on mains
5. Web/mobile done checkbox and mandatory archive confirm
6. Tests and user doc update

## Complexity Tracking

No constitution violations.

## Files Modified

- packages/contracts/src/orchestrationV2.ts
- packages/contracts/src/settings.ts
- packages/contracts/src/threadLifecycle.ts
- apps/server/src/orchestration-v2/ThreadAgents.ts
- apps/server/src/orchestration-v2/ThreadAgents.test.ts
- apps/server/src/orchestration-v2/Orchestrator.ts
- apps/server/src/orchestration-v2/ProjectionStore.ts
- packages/client-runtime/src/operations/commands.ts
- packages/client-runtime/src/state/threadCommands.ts
- apps/web/src/components/threadActionMenu.logic.ts
- apps/web/src/components/threadActionMenu.logic.test.ts
- apps/web/src/hooks/useThreadActionMenu.ts
- apps/web/src/hooks/useThreadActions.ts
- apps/web/src/components/Sidebar.tsx
- apps/web/src/components/sidebar/SidebarThreadRow.tsx
- apps/mobile/src/features/home/useThreadListActions.ts
- docs/user/thread-sidebar.md
- specs/002-session-lifecycle-tasks/
