# Micro-Constitution: 001-durable-agent-routing-occupancy

**Generated**: 2026-12-31T14:33:23Z
**Immutable**: This document cannot be modified during the pipeline run. If scope changes are needed, the pipeline must pause, a new constitution must be generated, and the run restarts from Phase 0.

## Run Configuration

| Field                     | Value                                                                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Spec ID**               | 001                                                                                                                                                                                         |
| **Feature Name**          | durable-agent-routing-occupancy                                                                                                                                                             |
| **Problem Statement**     | T3 Code durable-agent routing chain: Prime inbox intake, required agent types, no broken links, builder vacant/busy occupancy, tester-builder loop, merger gate, cleanup back up the chain. |
| **Target Repository**     | /home/shawnowen/.t3/worktrees/t3code/t3-35452e79-e8e0e75522c8fe9f                                                                                                                           |
| **Branch Convention**     | Stay on T3 worktree branch `t3/builder-t3-agent-routing-occupancy-1` (assigned checkout). Spequa `001-durable-agent-routing-occupancy` is reserved and unused so the worktree stays bound.  |
| **Autonomy Level**        | HIGH                                                                                                                                                                                        |
| **Timeout**               | 60 minutes                                                                                                                                                                                  |
| **Deploy Target**         | none                                                                                                                                                                                        |
| **Score Threshold**       | 10/10                                                                                                                                                                                       |
| **Max Retries Per Phase** | 3                                                                                                                                                                                           |

## Quality Standards

- **Gate requirement**: 14-gate PR checklist passes, local tests green, 0 security findings
- **Test requirement**: Routing engine, occupancy API, and MCP snapshot tests pass
- **Doc requirement**: Spec artifacts complete; no user-doc change unless internals guidance would otherwise be wrong

## Constitution Constraints

- T3 `AGENTS.md` wins over Spequa defaults: smallest model, contracts in `packages/contracts`, Effect services, no repo-wide checks, do not merge unless asked.
- Do not settle the parent durable thread.
- Work only on hp-lenovo.
- PR assignee is ShawnOwen. Link fleet-board #589.
- Spequa close/merge waits for the parent tester/merger sessions. This builder opens the PR and stops.

## Success Criteria

- **SC-001**: Intake that does not enter through Prime is refused.
- **SC-002**: A configured chain with a missing hop is refused as a broken link.
- **SC-003**: A busy builder receives no new work; after cleanup the builder is vacant.
- **SC-004**: Merger accepts work only from the tester after a pass.
- **SC-005**: Routers and orchestrators can read occupancy through the occupancy API.
