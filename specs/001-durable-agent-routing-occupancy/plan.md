# Implementation Plan: durable-agent routing occupancy

**Branch**: `t3/builder-t3-agent-routing-occupancy-1` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/001-durable-agent-routing-occupancy/spec.md`

## Summary

Add a portable routing contract, a pure chain engine, a persisted occupancy API, and an MCP tool so Prime intake, typed hops, builder vacant/busy, tester loop, merger gate, and cleanup are enforced on the server.

## Technical Context

**Language/Version**: TypeScript, Node ^24.13.1  
**Primary Dependencies**: Effect Schema, existing MCP toolkit, ServerConfig  
**Storage**: `{stateDir}/agent-routing.json`  
**Testing**: `vp test run` on routing engine, service, and MCP snapshot  
**Target Platform**: T3 server (web/desktop/mobile consume the contract later)  
**Project Type**: monorepo app  
**Performance Goals**: snapshot is a single file read; no thread-list payload growth  
**Constraints**: this slice only; no sidebar chrome; do not merge  
**Scale/Scope**: one hierarchy per environment; work items bounded by open chain jobs

## Constitution Check

- Contracts in `packages/contracts`
- Server capability is an Effect service
- MCP handler stays thin
- Tests at the engine and service layer
- AGENTS.md: no merge, PR assigned to ShawnOwen

## PR Readiness Gate

### Normal Local Gate

Command: `vp test run apps/server/src/agentRouting/routingEngine.test.ts apps/server/src/agentRouting/AgentRouting.test.ts apps/server/src/mcp/toolkits/core.test.ts -t "routing"`

Expected result: exit code 0

### Adversarial Probes

| Probe        | Command             | Expected result             | Evidence    |
| ------------ | ------------------- | --------------------------- | ----------- |
| busy builder | routingEngine tests | second assign refused       | test output |
| merger skip  | routingEngine tests | merger from builder refused | test output |
| broken link  | routingEngine tests | configure refused           | test output |

### Optional Judge Harness

Command: `N/A`

Expected result: `N/A`

### CI Mirror Expectation

`vp run check:changed` before push. Full repo CI is out of scope for this worktree.

## Project Structure

### Documentation (this feature)

```text
specs/001-durable-agent-routing-occupancy/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/
└── tasks.md
```

### Source Code

```text
packages/contracts/src/agentRouting.ts
apps/server/src/agentRouting/routingEngine.ts
apps/server/src/agentRouting/AgentRouting.ts
apps/server/src/mcp/toolkits/thread/tools.ts
apps/server/src/mcp/toolkits/thread/handlers.ts
```

## Files Modified

- packages/contracts/src/agentRouting.ts
- packages/contracts/src/index.ts
- packages/contracts/src/environment.ts
- apps/server/src/agentRouting/routingEngine.ts
- apps/server/src/agentRouting/routingEngine.test.ts
- apps/server/src/agentRouting/AgentRouting.ts
- apps/server/src/agentRouting/AgentRouting.test.ts
- apps/server/src/environment/ServerEnvironment.ts
- apps/server/src/orchestration-v2/runtimeLayer.ts
- apps/server/src/mcp/toolkits/thread/tools.ts
- apps/server/src/mcp/toolkits/thread/handlers.ts
- apps/server/src/mcp/toolkits/core.test.ts
- apps/server/src/mcp/linkOrigin.test.ts
- apps/server/src/peer/PeerForwarding.test.ts
- packages/shared/src/t3McpToolPresentation.ts
- specs/001-durable-agent-routing-occupancy/**

## Implementation phases

1. Contract schemas
2. Pure engine + tests
3. Persisted service + tests
4. MCP tool + presentation
5. Capability flag
