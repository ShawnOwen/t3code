# Scorecard: 001-durable-agent-routing-occupancy

**Verdict**: CONDITIONAL_PASS — implementation and tests landed; merge held for parent tester/merger sessions.
**Deploy**: skipped (`deploy_target=none`)
**Merge**: held. Parent policy: do not merge in this builder run.

| Requirement           | Result  | Evidence                                                         |
| --------------------- | ------- | ---------------------------------------------------------------- |
| Prime intake          | PASS    | `routingEngine.test.ts` refuses non-Prime intake                 |
| Broken links          | PASS    | configure refuses missing tester hop                             |
| Occupancy             | PASS    | busy builder refuses a second assignment; cleanup returns vacant |
| Tester/merger/cleanup | PASS    | fail loops to builder; merger only after tester pass             |
| Resource caps         | PASS    | worktree cap refusal                                             |
| Occupancy API         | PASS    | `AgentRouting` persist/reload + MCP snapshot                     |
| Portable contract     | PASS    | `packages/contracts/src/agentRouting.ts`                         |
| Paid MCP eval         | SKIPPED | no `.env` API key on hp-lenovo; dry-run built the case           |

Merge hold authority: builder brief “Do not merge unless policy requires.”
