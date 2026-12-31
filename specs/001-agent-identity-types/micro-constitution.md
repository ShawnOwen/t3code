# Micro-Constitution: 001-agent-identity-types

**Generated**: 2026-12-31T14:32:00Z
**Immutable**: This document cannot be modified during the pipeline run. If scope changes are needed, the pipeline must pause, a new constitution must be generated, and the run restarts from Phase 0.

## Run Configuration

| Field                     | Value                                                                                                                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Spec ID**               | 001                                                                                                                                                                                                            |
| **Feature Name**          | agent-identity-types                                                                                                                                                                                           |
| **Problem Statement**     | T3 Code durable agent identity: required type Router\|Orchestrator\|Builder\|Tester\|Merger, persona display name separate from routing ID, migrate AGENT_ title-only agents, keep PR 26 main-thread contract. |
| **Target Repository**     | /home/shawnowen/.t3/worktrees/t3code/t3-ed106e8a-f225d2355efdc2b6                                                                                                                                              |
| **Branch Convention**     | 001-agent-identity-types from main; this run stays on assigned worktree branch t3/builder-t3-agent-identity-types-spequa                                                                                       |
| **Autonomy Level**        | HIGH                                                                                                                                                                                                           |
| **Timeout**               | 180 minutes                                                                                                                                                                                                    |
| **Deploy Target**         | none                                                                                                                                                                                                           |
| **Score Threshold**       | 10/10                                                                                                                                                                                                          |
| **Max Retries Per Phase** | 3                                                                                                                                                                                                              |

## Quality Standards

- **Gate requirement**: 14-gate PR checklist passes, CI green, 0 security findings
- **Test requirement**: All existing tests pass, new tests added for new acceptance criteria
- **Doc requirement**: Score >= 9.0 on 5-dimension rubric (Accuracy, Completeness, Cross-References, Clarity, Maintainability)

## Constitution Constraints

- Keep the PR 26 persistent-agent contract: one main thread, never settle/archive/delete, profile on the main thread, routing ID stable across rename.
- Compatible extension only: existing fields `id`, `name`, `purpose`, `accepts`, `returns`, `projectIds`, `routes`, `instructions` stay.
- Lenient read of stored profiles so a later rule never drops an agent from a thread list.
- Contracts live in `packages/contracts` and stay portable to EQUA Suite.
- This slice implements identity and type only. Lifecycle, UI filters/lineage, routing/occupancy, and EQUA Suite runtime stay sibling slices.
- Do not merge unless delivery policy requires it. Open a PR assigned to ShawnOwen.

## Success Criteria

- SC-001 Saving without a type fails
- SC-002 Saved agent round-trips type, persona, routing ID, projectIds, repos
- SC-003 Main thread titles use the persona
- SC-004 Stored agents without type still load
- SC-005 AGENT_ titles still parse for unset threads
- SC-006 Main-thread settle/archive/delete remain refused
- SC-007 Contract and affected unit tests pass
