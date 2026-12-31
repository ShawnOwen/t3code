# Research: durable-agent routing occupancy

## Unknowns

### Where hierarchy and occupancy live

**Finding**: Persistent agent profiles live on the main thread (`packages/contracts/src/threadAgent.ts`). Occupancy is runtime state, not profile text. Environment files already live under `stateDir` (`apps/server/src/config.ts:150-163`).

**Decision**: Persist routing state in `{stateDir}/agent-routing.json`. Keep profile routes as they are. Routing nodes reference `ThreadAgentId`.

**Rejected**: Event-sourcing occupancy through Orchestrator in this slice — larger than the occupancy API needs, and sibling identity/lifecycle slices already touch thread commands.

### Where agent type lives

**Finding**: Identity slice owns required type on agent setup. This branch has no `type` on `ThreadAgentMain`.

**Decision**: Routing nodes carry `type`. Intake matching uses node type. When identity lands, configure can copy profile type onto the node.

### How routers see occupancy

**Finding**: Agents reach server capabilities through MCP (`t3_agent`). UI occupancy lights belong to the UI slice.

**Decision**: Add `t3_agent_routing` with `snapshot` (read) and write actions. Snapshot includes occupancy.

### Resource caps

**Finding**: Builders can create worktrees (`vcsCreateWorktree`). There is no per-builder occupancy cap.

**Decision**: Hierarchy caps `maxConcurrentJobs` (default 1) and `maxWorktrees` (default 1). Intake reports `worktreeCount`; assignment refuses when over cap.

### Prime

**Finding**: The brief names Prime as the unified inbox. PR #26 agents are addressed by agent id / main thread.

**Decision**: Hierarchy stores `primeAgentId`. Intake `entryAgentId` must equal Prime.

## Existing patterns

- Route target existence check: `ThreadAgents.ts:90-99`
- MCP toolkit registration: `apps/server/src/mcp/toolkits/thread/tools.ts`
- Effect service shape: `docs/internals/02_effect-services.md`
