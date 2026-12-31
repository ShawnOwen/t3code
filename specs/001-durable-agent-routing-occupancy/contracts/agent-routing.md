# Contract: durable-agent routing

Portable Equa Suite surface. Source of truth: `packages/contracts/src/agentRouting.ts`.

## MCP `t3_agent_routing`

| Action      | Access        | Result                                       |
| ----------- | ------------- | -------------------------------------------- |
| `snapshot`  | read          | hierarchy, occupancy, work items             |
| `configure` | write         | saved hierarchy                              |
| `intake`    | write         | work item assigned through the chain         |
| `occupancy` | read or write | one builder or the full map                  |
| `advance`   | write         | tester handoff, fail, pass, or merger accept |
| `cleanup`   | write         | complete the item and free the builder       |

## Occupancy API

`GET`-equivalent: `snapshot` / `occupancy` without `state`.

`SET`-equivalent: `occupancy` with `builderAgentId` and `vacant|busy`. Direct busy is allowed only when the engine would also allow it; intake is the normal path to busy.

Routers and orchestrators MUST read occupancy before assigning a builder.

## Refusal codes

- `prime_required`
- `broken_link`
- `builder_busy`
- `resource_cap`
- `merger_requires_tester`
- `cleanup_requires_merge`
- `hierarchy_missing`
- `reconfigure_blocked`

## Equa Suite port notes

Keep field names stable: `primeAgentId`, `nodes`, `occupancy`, `vacant`, `busy`, `intakeId`, `classification`, `tags`, `ephemeralTaskIds`.
