# Micro-Constitution: 003-agent-ui-filters-lineage

**Generated**: 2026-12-31T14:33:00Z
**Immutable**: This document cannot be modified during the pipeline run. If scope changes are needed, the pipeline must pause, a new constitution must be generated, and the run restarts from Phase 0.

## Run Configuration

| Field                     | Value                                                                                                                                                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Spec ID**               | 003                                                                                                                                                                                                                         |
| **Feature Name**          | agent-ui-filters-lineage                                                                                                                                                                                                    |
| **Problem Statement**     | T3 Code agent UI/UX: filter by agent, task, and durable/running; show agent persona on sessions; convert a normal session to an agent from the thread menu like Move to project; show routing lineage with no broken links. |
| **Target Repository**     | /home/shawnowen/.t3/worktrees/t3code/t3-4b687b9d-9227d48364c57a56                                                                                                                                                           |
| **Branch Convention**     | 003-agent-ui-filters-lineage from main; implementation stays on assigned worktree branch `t3/builder-t3-agent-ui-filters-lineage`                                                                                           |
| **Autonomy Level**        | HIGH                                                                                                                                                                                                                        |
| **Timeout**               | 180 minutes                                                                                                                                                                                                                 |
| **Deploy Target**         | none                                                                                                                                                                                                                        |
| **Score Threshold**       | 10/applicable                                                                                                                                                                                                               |
| **Max Retries Per Phase** | 3                                                                                                                                                                                                                           |

## Quality Standards

- **Gate requirement**: 14-gate PR checklist passes, CI green, 0 security findings
- **Test requirement**: All existing tests pass, new tests added for new acceptance criteria
- **Doc requirement**: User-facing sidebar docs stay accurate; i18n catalogs regenerated

## Constitution Constraints

- T3 Code `AGENTS.md` is the project authority: smallest model, hit every surface, i18n, no merge unless asked.
- This slice consumes identity and lifecycle contracts. It does not store a new type enum or rewrite settle internals.
- Do not run `pi-agent approve`. Convert automates pin, never-settle, and the existing setup form.
- Spec number 003 matches fleet-board #589 slice 3 so sibling 001 identity artifacts do not collide on merge.
- Do not merge the PR unless delivery policy requires it.

## Success Criteria

- **SC-001**: A durable agent row is recognizable without an `AGENT_` title prefix.
- **SC-002**: Agent, Task, and Durable filters combine with project and environment scope and still show an agent's sessions.
- **SC-003**: Convert to agent sits beside Move to project and opens the durable setup form after pin.
- **SC-004**: Lineage shows session → task → owning durable agent → routes, with missing targets labeled rather than dead links.
- **SC-005**: Task rows keep a done checkbox; durable agent rows have no settle checkbox.
