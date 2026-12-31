# Research: agent UI filters and lineage

## Unknowns

1. Where filters live today.
2. How settlement is already suppressed for mains.
3. How convert/setup already works.
4. Whether mobile has durable-agent chrome.
5. How to consume identity type without storing it.

## Findings

- Project/environment scope is the sidebar project combobox (`apps/web/src/components/Sidebar.tsx` project scope items). Agent filter is a separate robot menu (`SidebarAgentFilter.tsx`) with All / Agents only / Hide agents / one agent.
- `sidebarThreadSupportsSettlement` already returns false for `agentKind === "main"` (`Sidebar.logic.ts`).
- Setup opens through `openThreadAgentDialog` from `agent:setup` (`useThreadAgentActions.ts`). Menu currently nests this under Agent (`threadActionMenu.logic.ts`).
- Main summary already carries `id`, `name`, and `routes` (`packages/contracts/src/threadAgent.ts`). Type is not on this branch; identity sibling has not landed a type field yet.
- `apps/mobile` has no `thread.agent` reads. Durable-agent mobile chrome is N/A for this slice.
- Lineage panel is `ThreadRelationshipsControl.tsx` and currently shows parent/child/subagent rows, not agent routes.
- Pin is available from `useThreadActions().pinThread`.

## Recommended approach

Extend existing filter, badge, menu, and lineage components. Read optional `type` if a later identity merge adds it. Keep settle internals unchanged.

## Alternatives rejected

- New contract fields in this slice: owned by identity.
- Waiting for sibling PRs: Shawn asked parallel slices.
- Running Pi approve: explicitly forbidden.
