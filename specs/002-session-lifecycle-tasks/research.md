# Research: 002-session-lifecycle-tasks

## Unknowns

1. What currently refuses settle on agents?
2. Are `AGENT_` titled threads without setup treated as agents?
3. Does archive already double-check?
4. Do tasks already pair to GitHub issues?
5. What happens to settle rules when an agent moves or is removed?

## Findings

### Agent refusal

`threadAgentRefusal` in `apps/server/src/orchestration-v2/ThreadAgents.ts` refuses `thread.settle`, `thread.archive`, `thread.delete`, and enabling auto-settle when `thread.agent?.kind === "main"`. Orchestrator calls this before mutation.

### Title prefix is not durability

`threadAgentTitle` writes `AGENT_<NAME>`, and the UI lists `AGENT_` threads with no agent as "Not set up". Those threads are not mains, so Settle remains available. This slice keeps that: they are tasks until setup.

### Archive confirmation

`confirmThreadArchive` defaults to false in `packages/contracts/src/settings.ts`. Web checks the setting before `dialogs.confirm`. Mobile archive has no confirm; delete does.

### Issue pairing

Threads already support `thread.issue.link` / `unlink`. A task can pair to a GitHub issue without a new tracker.

### Convert / remove

`planThreadAgentChange` disables auto-settle and unpins-settled when a thread becomes a main. Removing a main clears `autoSettleDisabledAt`. Previous mains become children and can settle again.

### Settle vs done

Settle currently means "done for now" and moves the thread to Settled. This slice keeps settle as visibility and adds formal done.

## Recommended approach

- Classify durability only by agent main membership
- Add optional `taskDoneAt` and `definitionOfDone`
- Add `thread.task.complete` that requires definition of done, then settles and archives
- Unarchive clears done
- Force archive confirmation on web, desktop, and mobile; default the setting to true
- Extend agent refusal to `thread.task.complete`
- On convert to main: clear done fields
- On remove: leave the thread open and not done

## Alternatives rejected

- Treat `AGENT_` titles as durable: contradicts PR #26 setup model
- Make settle equal done: hides unfinished work
- Server-require `confirmed` on archive: breaks every existing dispatch and cascade; client double-check plus server agent refusal is enough for this slice
