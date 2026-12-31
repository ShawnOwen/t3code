# Implementation Plan: Durable agent identity and five types

**Branch**: `t3/builder-t3-agent-identity-types-spequa` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/001-agent-identity-types/spec.md`

## Summary

Extend the PR 26 `ThreadAgent` contract with a required write-time type, optional portable repos, persona titles, and lenient stored reads. Setup and `t3_agent` force the type. Title-only `AGENT_` threads stay discoverable until setup.

## Technical Context

**Language/Version**: TypeScript, Node 26  
**Primary Dependencies**: Effect Schema, existing T3 contracts  
**Storage**: Profile on the main thread via `thread.metadata-updated`  
**Testing**: `vp test` in contracts, server, web  
**Target Platform**: T3 server, web, desktop; mobile decode  
**Project Type**: monorepo app  
**Performance Goals**: thread lists keep summaries without instructions  
**Constraints**: compatible PR 26 extension; this worktree only  
**Scale/Scope**: identity slice only

## Constitution Check

- Compatible extension of PR 26: yes
- Lenient stored read: yes
- Sibling slices not implemented: yes
- Contracts portable: yes

## PR Readiness Gate

### Normal Local Gate

Command: `vp test run packages/contracts/src/threadAgent.test.ts apps/server/src/orchestration-v2/ThreadAgents.test.ts apps/web/src/threadAgents.test.ts apps/web/src/components/ThreadAgentDialog.logic.test.ts`

Expected result: exit code 0

### Adversarial Probes

| Probe                | Command                                       | Expected result      | Evidence             |
| -------------------- | --------------------------------------------- | -------------------- | -------------------- |
| write without type   | contract decode of main profile omitting type | fails                | threadAgent.test.ts  |
| stored PR 26 profile | stored decode omitting type and repos         | succeeds, agent kept | threadAgent.test.ts  |
| AGENT_ title parse   | agentNameFromTitle("AGENT_SLACK_FLEET")       | Slack Fleet          | threadAgents.test.ts |

## Project Structure

```
packages/contracts/src/threadAgent.ts
packages/contracts/src/threadAgent.test.ts
apps/server/src/orchestration-v2/ThreadAgents.ts
apps/web/src/components/ThreadAgentDialog.tsx
apps/server/src/mcp/toolkits/thread/tools.ts
docs/user/thread-sidebar.md
specs/001-agent-identity-types/
```

## Files Modified

- packages/contracts/src/threadAgent.ts
- packages/contracts/src/threadAgent.test.ts
- apps/server/src/orchestration-v2/ThreadAgents.ts
- apps/server/src/orchestration-v2/ThreadAgents.test.ts
- apps/server/src/orchestration-v2/RuntimePolicy.test.ts
- apps/server/src/orchestration-v2/runtimeLayer.test.ts
- apps/server/src/mcp/toolkits/core.test.ts
- apps/server/src/mcp/toolkits/thread/tools.ts
- apps/server/src/provider/agentContextBudget.json
- scripts/scenarios/persistent-agent-moves-between-threads.e2e.ts
- apps/web/src/components/ThreadAgentDialog.tsx
- apps/web/src/components/ThreadAgentDialog.logic.test.ts
- apps/web/src/threadAgents.test.ts
- apps/web/src/components/Sidebar.browser.test.tsx
- docs/user/thread-sidebar.md
- specs/001-agent-identity-types/**

## Implementation

1. Extend contract schemas, helpers, and tests
2. Retitle main threads to persona; keep AGENT_ parse for unset threads
3. Force type in setup form; show routing ID
4. Include type in provider instructions
5. Update user docs for the title rule
6. Run targeted tests, i18n generate, check:changed

## Complexity Tracking

No new services. Occupancy and routing stay out of this slice.
