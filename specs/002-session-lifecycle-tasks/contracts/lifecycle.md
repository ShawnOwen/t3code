# Contract: session lifecycle

## Classification

```
isDurableAgentMain(thread) = thread.agent?.kind === "main"
isTaskThread(thread) = !isDurableAgentMain(thread)
```

## Commands

### thread.archive with definitionOfDone

Input: `threadId`, optional `definitionOfDone` (trimmed, non-empty)

When `definitionOfDone` is set, archive is formal task completion:

- refuse if durable main
- set `taskDoneAt`, `definitionOfDone`
- apply settle
- apply archive

### thread.unarchive

Also clears `taskDoneAt` and `definitionOfDone`.

### thread.agent.set

- becoming main: clear done fields, unsettle, disable auto-settle
- removing main: thread becomes a task, not done

## Client rules

- Task rows show a done checkbox
- Durable mains show neither done nor settle
- Archive always confirms before dispatch
