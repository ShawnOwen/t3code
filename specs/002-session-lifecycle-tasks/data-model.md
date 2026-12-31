# Data Model: 002-session-lifecycle-tasks

## Thread lifecycle fields

| Field                           | Type                            | Meaning                       |
| ------------------------------- | ------------------------------- | ----------------------------- |
| `agent.kind`                    | `"main"` \| `"child"` \| absent | `main` is durable             |
| `taskDoneAt`                    | DateTime \| null \| absent      | Formal done timestamp         |
| `definitionOfDone`              | string \| null \| absent        | Text confirmed at done        |
| `settledOverride` / `settledAt` | existing                        | Visibility, not done          |
| `snoozedUntil`                  | existing                        | Hide, not done                |
| `archivedAt`                    | existing                        | Leaves active list and search |
| `issues`                        | existing                        | Optional GitHub pairing       |

## Classification

- Durable agent: `agent.kind === "main"`
- Task: every other undeleted thread, including children, subagents, side chats, and `AGENT_` titles without setup

## State machine

```
                    convert to agent main
     Task open  -------------------------->  Durable main
        |  ^                                   |  ^
        |  | unarchive / reopen                |  | (illegal: settle/done/archive)
        |  |                                   v  |
        |  +----- snooze/settle/hide ---- Task open (not done)
        |
        | check done + definition of done
        v
     Task done = settled + archived
        |
        | unarchive
        v
     Task open (done cleared)

     Durable main --remove agent--> Task open (not done)
     Durable main --move agent----> previous main becomes child task
```

## Commands

- `thread.task.complete { threadId, definitionOfDone }`
- existing settle/snooze/archive/unarchive/agent.set
