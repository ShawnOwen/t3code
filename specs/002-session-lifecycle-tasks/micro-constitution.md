# Micro-Constitution: 002-session-lifecycle-tasks

**Generated**: 2026-12-31T14:34:00Z
**Immutable**: This document cannot be modified during the pipeline run. If scope changes are needed, the pipeline must pause, a new constitution must be generated, and the run restarts from Phase 0.

## Run Configuration

| Field                     | Value                                                                                                                                                                                     |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Spec ID**               | 002                                                                                                                                                                                       |
| **Feature Name**          | session-lifecycle-tasks                                                                                                                                                                   |
| **Problem Statement**     | T3 Code session lifecycle: durable agents never settle; every other session is a task thread with a done checkbox, definition of done, and archive double-check; snooze/hide is not done. |
| **Target Repository**     | /home/shawnowen/.t3/worktrees/t3code/t3-99c26954-f92bae9a8c72fe67                                                                                                                         |
| **Branch Convention**     | 002-session-lifecycle-tasks from main                                                                                                                                                     |
| **Autonomy Level**        | HIGH                                                                                                                                                                                      |
| **Timeout**               | 180 minutes                                                                                                                                                                               |
| **Deploy Target**         | none                                                                                                                                                                                      |
| **Score Threshold**       | 10/10                                                                                                                                                                                     |
| **Max Retries Per Phase** | 3                                                                                                                                                                                         |

## Quality Standards

- **Gate requirement**: 14-gate PR checklist passes, CI green, 0 security findings
- **Test requirement**: All existing tests pass, new tests added for new acceptance criteria
- **Doc requirement**: Score >= 9.0 on 5-dimension rubric (Accuracy, Completeness, Cross-References, Clarity, Maintainability)

## Constitution Constraints

- Server authority: orchestration refuses illegal settle, archive, delete, and done transitions.
- Contracts live in `packages/contracts`.
- Multi-surface: web, desktop, and mobile share the same lifecycle rules.
- Performance: new shell fields stay optional and small.
- Test-first for lifecycle refusals and done/archive transitions.
- Simplicity: durability is `agent.kind === "main"`, not an `AGENT_` title prefix.

## Success Criteria

- SC-001: Durable agent main threads cannot settle, auto-settle, archive, delete, or mark done.
- SC-002: Every non-main session, including subagents and `AGENT_` titled threads that are not set up as agents, is a task with a done checkbox.
- SC-003: Snooze, hide, background work, and settle-without-done do not mark a task done.
- SC-004: Checking done records a definition of done, settles, archives, and removes the thread from the active list.
- SC-005: Archive always requires a double-check confirmation on web, desktop, and mobile.
- SC-006: Converting a task to an agent unsets done/settled and disables auto-settle; removing an agent returns the thread to an open task.
- SC-007: Equa Suite portable invariants are recorded in this spec directory.
