# Research: Durable agent identity and five types

## Unknowns

1. How to add required `type` without dropping stored PR 26 agents
2. Whether title should keep the `AGENT_` prefix
3. How to associate repos without replacing `projectIds`
4. Default type for existing agents
5. Whether this slice owns occupancy or never-settle UX

## Findings

### Stored decode must stay lenient

`StoredThreadAgent` catches decode failure and returns null (`packages/contracts/src/threadAgent.ts:60-65`). If write-required `type` were also required on read, every PR 26 agent would disappear from lists.

**Decision**: Write schema requires `type`. Stored schema accepts missing `type` and missing `repos`. Unknown stored type becomes unset.

### Title prefix

`threadAgentTitle` currently returns `AGENT_<NAME>` so search finds agents (`packages/contracts/src/threadAgent.ts:90-93`). Shawn asked for persona names. Title-only threads still use `agentNameFromTitle` (`apps/web/src/threadAgents.ts:44-68`).

**Decision**: After setup, title is the persona. Keep `AGENT_` parsing for threads that are not yet agents.

### Repos

Projects already have `repositoryIdentity` (`packages/contracts/src/project.ts:185`). EQUA Suite may not share T3 `ProjectId`s.

**Decision**: Keep `projectIds`. Add optional `repos: string[]` of canonical keys or remote URLs, max 50, empty default.

### Existing agents

Silent default type would violate "setup must force the choice."

**Decision**: Existing agents load with unset type. Next save requires a type. No automatic assignment.

### Sibling ownership

Occupancy UI, never-settle checkbox, filters, convert automation, and EQUA Suite runtime are sibling slices.

**Decision**: Store `type: builder` and identity fields only.

## Alternatives rejected

- Encode type in the title: not machine-stable
- New agent table: PR 26 stores the profile on the thread
- Require type on stored read: drops existing agents
