# Data model: durable-agent routing occupancy

## AgentRoutingType

`router | orchestrator | builder | tester | merger`

One type per node. Hierarchy is configuration.

## RoutingNode

| Field      | Meaning                              |
| ---------- | ------------------------------------ |
| agentId    | Persistent agent id                  |
| type       | Required chain type                  |
| upstream   | Agent ids that may hand work here    |
| downstream | Agent ids this node may hand work to |

## RoutingHierarchy

| Field             | Meaning                         |
| ----------------- | ------------------------------- |
| primeAgentId      | Only intake entry               |
| nodes             | Typed nodes                     |
| maxConcurrentJobs | Builder job cap, default 1      |
| maxWorktrees      | Builder worktree cap, default 1 |

Validation:

- Prime exists and is `orchestrator` or `router`
- At least one router or orchestrator, one builder, one tester, one merger
- Every upstream/downstream id exists
- Builder downstream includes a tester
- Tester downstream includes the builder (loop) and a merger
- Merger cleanup returns toward Prime
- No self-links

## BuilderOccupancy

| Field          | Meaning                          |
| -------------- | -------------------------------- |
| builderAgentId | Builder node                     |
| state          | `vacant` (green) or `busy` (red) |
| workId         | Current work, or null            |
| worktreeCount  | Last reported worktree count     |

## RoutingWorkItem

| Field            | Meaning                          |
| ---------------- | -------------------------------- |
| id               | Work id                          |
| intakeId         | Original input id                |
| entryAgentId     | Must be Prime                    |
| classification   | Required label                   |
| tags             | String tags                      |
| state            | Chain state                      |
| currentAgentId   | Current hop                      |
| builderAgentId   | Assigned builder                 |
| history          | Hop list                         |
| ephemeralTaskIds | Spawned subagent/task thread ids |
| staging          | True while tester owns the item  |

## Chain states

```text
intake -> classified -> routed -> building <-> testing -> merging -> cleanup -> complete
```

- `building` sets builder busy
- tester fail returns to `building`
- tester pass moves to `merging`
- merger accept moves to `cleanup`
- cleanup complete sets builder vacant and state `complete`

## RoutingSnapshot

Hierarchy, occupancy map, open and completed work items. Routers and orchestrators read this.
