# Data Model: Durable agent identity

## ThreadAgentType

Enum, lowercase wire values:

| Value          | Meaning                                                       |
| -------------- | ------------------------------------------------------------- |
| `router`       | Classification matching engine                                |
| `orchestrator` | Delegates, watches, traces; does not do builder work          |
| `builder`      | Constrained code environment; occupancy UI is a sibling slice |
| `tester`       | Staging/CI/e2e pair with builder                              |
| `merger`       | Merge gate after tester                                       |

Invariant: a saved main agent has exactly one type. Type is not parent/child.

## ThreadAgentMain (write)

| Field        | Type                      | Required     | Notes                            |
| ------------ | ------------------------- | ------------ | -------------------------------- |
| kind         | `"main"`                  | yes          |                                  |
| id           | ThreadAgentId             | yes          | routing ID, stable across rename |
| name         | string 1-80               | yes          | persona display name             |
| type         | ThreadAgentType           | yes on write |                                  |
| purpose      | string 1-500              | yes          | PR 26                            |
| accepts      | string 1-1000             | yes          | PR 26                            |
| returns      | string 1-1000             | yes          | PR 26                            |
| instructions | string 1-12000            | yes          | PR 26                            |
| projectIds   | ProjectId[] max 50        | yes          | PR 26                            |
| repos        | string[] max 50           | default []   | canonical key or remote URL      |
| routes       | ThreadAgentRoute[] max 50 | yes          | PR 26                            |

## StoredThreadAgentMain (read)

Same as write, except:

- `type` optional; missing or unknown → unset
- `repos` optional; missing → `[]`

A stored profile that fails decode still becomes null, matching PR 26.

## ThreadAgentChild

Unchanged: `{ kind: "child", id }`

## Title

- Unset thread: may still be titled `AGENT_…`
- Saved main thread: title is persona `name`
- Routing ID is never required in the title

## EQUA Suite port names

Use the same JSON keys: `id`, `name`, `type`, `purpose`, `accepts`, `returns`, `instructions`, `projectIds`, `repos`, `routes`.
