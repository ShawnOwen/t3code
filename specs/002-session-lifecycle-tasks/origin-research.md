# Origin Research Report

Status: ORIGIN_RESEARCH_WARNINGS
Routing decision: compound-with-existing

## Scan Scope

| Source              | Included | Reason                            |
| ------------------- | -------- | --------------------------------- |
| specs               | no       | missing optional source           |
| docs                | yes      | repo-local source                 |
| templates/commands  | no       | missing optional source           |
| commands            | no       | missing optional source           |
| .github/agents      | no       | missing optional source           |
| .codex/prompts      | no       | missing optional source           |
| .claude/commands    | no       | missing optional source           |
| .comet/commands     | no       | missing optional source           |
| .agent/workflows    | no       | missing optional source           |
| .agents/commands    | no       | missing optional source           |
| .cursor/commands    | yes      | repo-local source                 |
| .gemini/commands    | no       | missing optional source           |
| .qwen/commands      | no       | missing optional source           |
| .opencode/command   | no       | missing optional source           |
| .windsurf/workflows | no       | missing optional source           |
| .kilocode/workflows | no       | missing optional source           |
| .augment/commands   | no       | missing optional source           |
| .roo/commands       | no       | missing optional source           |
| .codebuddy/commands | no       | missing optional source           |
| .qoder/commands     | no       | missing optional source           |
| .kiro/prompts       | no       | missing optional source           |
| .shai/commands      | no       | missing optional source           |
| .bob/commands       | no       | missing optional source           |
| .spequa/memory      | yes      | repo-local source                 |
| .spequa/config.yml  | yes      | repo-local source                 |
| .spequa/alignment   | yes      | repo-local source                 |
| git branches        | yes      | local and remote branch inventory |
| git worktrees       | yes      | local worktree inventory          |

## Related Work

| Path                                                      | Type    | Evidence                                                                         | Confidence | Recommended action        |
| --------------------------------------------------------- | ------- | -------------------------------------------------------------------------------- | ---------- | ------------------------- |
| docs/user/thread-sidebar.md                               | doc     | matched tokens: code, lifecycle, agents, never, settle, every, other, task       | high       | create-new-with-reference |
| docs/internals/16_performance-regressions.md              | doc     | matched tokens: code, agents, never, settle, every, other, task, thread          | high       | create-new-with-reference |
| .cursor/commands/spequa.14-create-pull-request.md         | command | matched tokens: code, durable, agents, never, every, other, task, thread         | high       | create-new-with-reference |
| .cursor/commands/spequa.00.10-run-pipeline.md             | command | matched tokens: code, lifecycle, agents, never, every, other, task, thread       | high       | create-new-with-reference |
| docs/user/source-control.md                               | doc     | matched tokens: code, agents, never, settle, every, other, task, thread          | high       | create-new-with-reference |
| docs/user/README.md                                       | doc     | matched tokens: code, durable, agents, never, settle, every, other, task         | high       | create-new-with-reference |
| docs/internals/04_environment-auth.md                     | doc     | matched tokens: code, agents, never, settle, every, other, task, thread          | high       | create-new-with-reference |
| docs/internals/03_providers.md                            | doc     | matched tokens: code, agents, never, settle, every, task, thread, definition     | high       | create-new-with-reference |
| .cursor/commands/spequa.7-checklist.md                    | command | matched tokens: code, agents, never, every, other, task, done, definition        | high       | create-new-with-reference |
| docs/user/workflows.md                                    | doc     | matched tokens: code, durable, agents, every, other, task, thread, definition    | high       | create-new-with-reference |
| docs/user/project-settings.md                             | doc     | matched tokens: code, never, settle, every, other, task, thread, archive         | high       | create-new-with-reference |
| docs/user/managed-policy.md                               | doc     | matched tokens: code, agents, every, other, task, thread, definition, archive    | high       | create-new-with-reference |
| docs/internals/07_server-updates.md                       | doc     | matched tokens: durable, never, settle, every, task, thread, definition, archive | high       | create-new-with-reference |
| docs/internals/02_effect-services.md                      | doc     | matched tokens: code, agents, never, every, other, task, thread, check           | high       | create-new-with-reference |
| .cursor/commands/spequa.9-test.md                         | command | matched tokens: code, agents, never, every, other, task, done, double            | high       | create-new-with-reference |
| .cursor/commands/spequa.4-clarify.md                      | command | matched tokens: lifecycle, agents, never, other, task, done, definition, double  | high       | create-new-with-reference |
| .cursor/commands/spequa.16-close.md                       | command | matched tokens: code, lifecycle, agents, never, every, other, task, done         | high       | create-new-with-reference |
| .cursor/commands/spequa.15.1-comet-pr-review.md           | command | matched tokens: code, agents, never, every, other, task, checkbox, definition    | high       | create-new-with-reference |
| .cursor/commands/spequa.13-code-review.md                 | command | matched tokens: code, agents, never, every, other, task, checkbox, definition    | high       | create-new-with-reference |
| docs/user/updating.md                                     | doc     | matched tokens: code, agents, settle, every, thread, archive, check, snooze      | high       | create-new-with-reference |
| docs/user/remote-access.md                                | doc     | matched tokens: code, agents, never, other, task, thread, done, check            | high       | create-new-with-reference |
| docs/user/multi-repo-projects.md                          | doc     | matched tokens: code, agents, never, every, other, task, thread, check           | high       | create-new-with-reference |
| docs/internals/05_remote.md                               | doc     | matched tokens: code, agents, never, every, other, task, thread, check           | high       | create-new-with-reference |
| docs/internals/01_architecture.md                         | doc     | matched tokens: code, durable, never, settle, every, other, thread, check        | high       | create-new-with-reference |
| .cursor/commands/spequa.3.0-diagnose.md                   | command | matched tokens: code, agents, never, other, task, definition, double, check      | high       | create-new-with-reference |
| .cursor/commands/spequa.16.1-review-status-audit.md       | command | matched tokens: code, durable, agents, never, every, task, done, check           | high       | create-new-with-reference |
| .cursor/commands/spequa.15-comet-review.md                | command | matched tokens: code, agents, never, every, other, task, thread, check           | high       | create-new-with-reference |
| .cursor/commands/spequa.14.2-pr-linkage-audit.md          | command | matched tokens: code, durable, agents, never, every, task, done, check           | high       | create-new-with-reference |
| .cursor/commands/spequa.10.10-design-system-gate.md       | command | matched tokens: code, agents, never, every, other, task, definition, check       | high       | create-new-with-reference |
| .cursor/commands/spequa.10.00-implement-plan.md           | command | matched tokens: code, agents, never, task, thread, archive, double, check        | high       | create-new-with-reference |
| .cursor/commands/spequa.00.60-formalize-codex-plan.md     | command | matched tokens: code, durable, agents, never, task, thread, done, check          | high       | create-new-with-reference |
| .cursor/commands/spequa.00.40-autonomy-retro.md           | command | matched tokens: code, agents, never, every, task, thread, definition, check      | high       | create-new-with-reference |
| docs/user/thread-migration.md                             | doc     | matched tokens: code, settle, other, thread, archive, check, snooze, not         | high       | create-new-with-reference |
| docs/user/subagents.md                                    | doc     | matched tokens: code, agents, never, other, task, thread, done, not              | high       | create-new-with-reference |
| docs/user/providers-acp.md                                | doc     | matched tokens: code, agents, never, every, other, thread, check, not            | high       | create-new-with-reference |
| docs/user/keybindings.md                                  | doc     | matched tokens: code, settle, every, thread, archive, double, snooze, not        | high       | create-new-with-reference |
| docs/user/background-service.md                           | doc     | matched tokens: code, agents, never, other, task, thread, check, not             | high       | create-new-with-reference |
| docs/user/activity-log.md                                 | doc     | matched tokens: code, never, every, task, thread, done, hide, not                | high       | create-new-with-reference |
| docs/internals/00_glossary.md                             | doc     | matched tokens: code, lifecycle, durable, settle, task, thread, check, not       | high       | create-new-with-reference |
| .cursor/commands/spequa.6.1-taskstoissues.md              | command | matched tokens: durable, agents, never, every, task, double, check, not          | high       | create-new-with-reference |
| .cursor/commands/spequa.6-tasks.md                        | command | matched tokens: agents, never, every, task, checkbox, double, check, not         | high       | create-new-with-reference |
| .cursor/commands/spequa.4.1-expert-decision.md            | command | matched tokens: agents, never, every, other, task, definition, check, not        | high       | create-new-with-reference |
| .cursor/commands/spequa.3-spequafy.md                     | command | matched tokens: code, agents, never, every, task, double, check, not             | high       | create-new-with-reference |
| .cursor/commands/spequa.2-problems.md                     | command | matched tokens: code, agents, never, every, other, done, check, not              | high       | create-new-with-reference |
| .cursor/commands/spequa.14.4-browser-session-preflight.md | command | matched tokens: code, agents, never, other, task, thread, check, not             | high       | create-new-with-reference |
| .cursor/commands/spequa.09.20-lint-and-build.md           | command | matched tokens: code, durable, agents, never, other, task, check, not            | high       | create-new-with-reference |
| .cursor/commands/spequa.01.00-constitution.md             | command | matched tokens: agents, never, every, other, task, definition, check, not        | high       | create-new-with-reference |
| .cursor/commands/spequa.00.35-recursive-blocker-loop.md   | command | matched tokens: code, lifecycle, agents, never, other, done, check, not          | high       | create-new-with-reference |
| docs/user/t3-json.md                                      | doc     | matched tokens: code, never, settle, every, thread, check, not                   | high       | create-new-with-reference |
| docs/user/secrets.md                                      | doc     | matched tokens: code, agents, never, every, thread, check, not                   | high       | create-new-with-reference |

## Warnings

- None

## Builder routing notes

- Decision recorded: `compound-with-existing` against `origin/t3code/verify-mobile-snoozed-threads` because that branch mentions snooze. It is related visibility work, not this lifecycle slice. Pipeline continues.
- Sibling identity spec on another worktree: `specs/001-agent-identity-types` (identity + five types). This slice is lifecycle and uses spec `002`.
- Baseline: ShawnOwen/t3code PR #26 (merged) — agent MAIN threads already refuse settle/archive/delete.
- Tracker: https://github.com/ShawnOwen/fleet-board/issues/589
- Cross-reference slices: identity, UI filters/lineage, routing/occupancy, Equa Suite port.
