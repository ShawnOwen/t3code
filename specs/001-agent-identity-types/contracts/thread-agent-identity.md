# Contract: Thread agent identity

Portable JSON for T3 Code and later EQUA Suite.

## Enum ThreadAgentType

```
router | orchestrator | builder | tester | merger
```

Exactly one value. Independent of thread `kind`.

## Write: ThreadAgentMain

```json
{
  "kind": "main",
  "id": "release-desk",
  "name": "Release Desk",
  "type": "merger",
  "purpose": "Ships releases",
  "accepts": "Release requests",
  "returns": "A version and its notes",
  "instructions": "Never skip the changelog.",
  "projectIds": ["project:t3code"],
  "repos": ["github.com/ShawnOwen/t3code"],
  "routes": [{ "when": "Needs a build", "agentId": "t3-builder" }]
}
```

Write decode fails when `type` is missing or not in the enum.

## Read: stored main

PR 26 records may omit `type` and `repos`. Readers treat missing `repos` as `[]` and missing `type` as unset. Unset type is not a valid save.

## Child

```json
{ "kind": "child", "id": "release-desk" }
```

## Invariants

1. `id` matches `^[a-z0-9]+(?:-[a-z0-9]+)*$`, max 64, immutable after create.
2. `name` is the persona; titles of saved main threads equal `name`.
3. `AGENT_` titles mark threads that are not yet agents.
4. Main threads refuse settle, archive, and delete.
5. `projectIds` remain the T3 project association; `repos` are portable locators.
6. Summary omits `instructions` and includes `type` and `repos`.

## Type roles (identity only)

- Router: matching engine; later deterministic pipelines
- Orchestrator: frontier delegate/watch/trace
- Builder: constrained implementation environment
- Tester: staging/CI/e2e pair
- Merger: final checks and cleanup signal
