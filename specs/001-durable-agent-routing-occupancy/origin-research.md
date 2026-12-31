# Origin Research Report

Status: ORIGIN_RESEARCH_RESUME_EXISTING
Routing decision: resume-existing

## Pipeline interpretation

The helper returned `resume-existing` with target `builder-t3-agent-routing-occupancy-1`. That target is **this** T3 worktree branch (`t3/builder-t3-agent-routing-occupancy-1`), not a second spec home.

Evidence:

- No `specs/` directory existed before this run.
- The interrupted Claude routing thread `mcp:launch:9665c7ceac189de5ea5421d072eb887303285e4bf66b732a85efe6ad6f11ebe6` stopped before the provider started and wrote no artifacts.
- Sibling slices (identity, lifecycle, UI, Equa Suite port) own different feature descriptions and had no specs at research time.

Decision used by this pipeline: **own this lane**. Create spec `001-durable-agent-routing-occupancy` in this worktree. Do not stop.

## Scan Scope

| Source             | Included | Reason                            |
| ------------------ | -------- | --------------------------------- |
| specs              | no       | missing optional source           |
| docs               | yes      | repo-local source                 |
| .cursor/commands   | yes      | Spequa kit installed for this run |
| .spequa/memory     | yes      | repo-local source                 |
| .spequa/config.yml | yes      | repo-local source                 |
| .spequa/alignment  | yes      | repo-local source                 |
| git branches       | yes      | local and remote branch inventory |
| git worktrees      | yes      | local worktree inventory          |

## Related Work

Token matches against Spequa command files and T3 docs are keyword overlap, not duplicate routing implementations. Persistent agents today store optional `{when, agentId}` routes on the agent profile (`packages/contracts/src/threadAgent.ts`) and refuse unknown route targets (`apps/server/src/orchestration-v2/ThreadAgents.ts`). There is no Prime intake, typed chain, or builder occupancy switch.

## Sibling cross-reference

| Slice                         | Owner thread                                 | Consumed here                                                                                                              |
| ----------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Identity and five types       | BUILDER t3-agent-identity-types Spequa       | Routing nodes carry `router \| orchestrator \| builder \| tester \| merger`. Identity owns setup UX for the required type. |
| Lifecycle and task checkboxes | BUILDER t3-agent-lifecycle-tasks Spequa grok | Spawned subagents stay ephemeral tasks. Durable mains never settle.                                                        |
| UI filters and lineage        | BUILDER t3-agent-ui-filters-lineage Spequa   | Occupancy and chain are API-visible here. Sidebar chrome is out of scope.                                                  |
| Equa Suite port               | BUILDER equa-suite-agent-port Spequa         | Portable contract lives in `packages/contracts/src/agentRouting.ts`.                                                       |

Tracker: https://github.com/ShawnOwen/fleet-board/issues/589
