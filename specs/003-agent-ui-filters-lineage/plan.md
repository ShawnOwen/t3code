# Implementation Plan: agent UI filters and lineage

## Technical Context

- Language: TypeScript / React
- Surfaces: web and desktop (shared web UI). Mobile N/A for durable-agent list chrome.
- Testing: `vp test run` unit tests; `vp run check:changed` before push
- i18n: wrap new strings, `vp run i18n:generate` in `apps/web`

## Constitution Check

Follows AGENTS.md: smallest UI change on existing agent components; i18n; no contract storage; no merge.

## Project Structure

Existing files only, plus spec artifacts.

## Implementation

1. Extend `threadAgents.ts` with session kind, Task/Durable filters, optional type reader, lineage route resolution.
2. Update badge, agent filter menu, and thread-view filter menu.
3. Add Convert to agent beside Move to project; pin then open setup.
4. Render routing lineage with missing-target labels.
5. Keep task settle checkbox; durable mains stay without it. Make the task checkbox a labeled done control.
6. Tests, i18n, user docs.
7. Mobile: record N/A.

## Files Modified

- `apps/web/src/threadAgents.ts`
- `apps/web/src/threadAgents.test.ts`
- `apps/web/src/components/sidebar/ThreadAgentBadge.tsx`
- `apps/web/src/components/sidebar/SidebarAgentFilter.tsx`
- `apps/web/src/components/sidebar/SidebarThreadRow.tsx`
- `apps/web/src/components/Sidebar.tsx`
- `apps/web/src/components/threadActionMenu.logic.ts`
- `apps/web/src/components/threadActionMenu.logic.test.ts`
- `apps/web/src/hooks/useThreadActionMenu.ts`
- `apps/web/src/hooks/useThreadAgentActions.ts`
- `apps/web/src/components/chat/ThreadRelationshipsControl.tsx`
- `apps/web/src/components/chat/threadDetailsItems.ts`
- `docs/user/thread-sidebar.md`
- `apps/web/src/i18n/translations/*.json` (generated)
- `specs/003-agent-ui-filters-lineage/**`

## Mobile

N/A. Mobile does not read `thread.agent` and has no project/environment/agent filter menu equivalent to web. Subagent sheet `ThreadAgentsSheet` is provider subagents, not durable agents.

## Complexity Tracking

None. Presentation on existing PR #26 model.
