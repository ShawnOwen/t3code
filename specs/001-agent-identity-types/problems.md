# Problems: Durable agent identity and five types

## Context

PR 26 added persistent agents to T3 Code: one main thread, a setup form, filters, and `t3_agent`. The live 0.1.18 app still shows many threads whose only agent mark is an `AGENT_` title. Shawn now needs a durable identity that can later route through Router, Orchestrator, Builder, Tester, and Merger, and that can port into EQUA Suite.

## Problem

Durable agents are identified by title prefix and a free-form name. They have no required type, no persona separate from the routing ID, and title-only `AGENT_` threads are not migrated onto the PR 26 contract. Sibling routing, lifecycle, UI, and EQUA Suite work cannot consume a stable identity.

## Affected Parties

- Shawn Owen, who finds standing agents today by searching `agent_`
- Durable agents and the parent orchestrator thread
- Sibling builders for lifecycle, UI, routing, and EQUA Suite
- Web, desktop, and mobile clients that read `ThreadAgent`
- MCP callers of `t3_agent`

## Scope & Quantification

- One identity contract for every durable agent in an environment
- Five exclusive types
- Existing PR 26 agents and untitled-as-agent `AGENT_` threads
- Out of scope: never-settle checkbox UX, sidebar filters, convert automation, Prime routing runtime, EQUA Suite implementation

## Root Cause Analysis

- Symptoms: titles start with `AGENT_`; search `agent_` is the finder; right-click still offers Settle on titled threads that were never set up
- Causal chain: PR 26 stored a profile but kept the title prefix as the human-visible identity; type was never modeled
- Five whys: routing needs a type; type was not required at setup; title carried both persona and durability; ID and display name were collapsed into one title
- Unknowns: how many live `AGENT_` threads exist on each machine (not queried here)

## Impact Assessment

- Business: durable fleet cannot be classified or ported
- User: persona names stay hidden behind `AGENT_` titles
- Operational: sibling slices cannot key occupancy, never-settle, or merge gates on type
- Technical: stored profiles without `type` must still decode

## Assumptions Challenged

- Title prefix is enough to mean durable: false after PR 26; many titled threads are not agents
- Name and routing ID can stay the same string: false; rename must keep routes
- Type can wait for the routing slice: false; setup must force the choice now
- Existing stored agents can require `type` on read: false; StoredThreadAgent is lenient

## Goals

- Every saved durable agent has exactly one type
- Persona display name is independent of routing ID
- Main thread title no longer has to start with `AGENT_`
- Routing ID stays traceable
- Agents associate with projects and repos
- Title-only `AGENT_` threads remain discoverable until setup
- PR 26 main-thread protections stay

## Success Preconditions

- PR 26 contract is on main (`packages/contracts/src/threadAgent.ts`)
- Setup form and `t3_agent` already exist
- Sibling slices consume this contract and do not redefine type

## Constraints

- Compatible extension of PR 26 fields
- Lenient stored decode
- Contracts in `packages/contracts`
- Work only on this hp-lenovo worktree
- Do not implement sibling slices

## Non-goals

- Never-settle / task checkbox UX
- Sidebar filters, convert-to-agent automation, lineage UI
- Prime routing runtime and builder vacant/busy occupancy UI
- EQUA Suite implementation
- Merging the PR unless delivery policy requires it

## Stakeholder Validation

- Shawn's 2026-12-31 voice brief in parent thread 1447c5d3-1e3f-4396-a19d-ddac07185509
- Fleet-board issue 589
- Builder handoff for this slice

## Risks

- Requiring `type` on stored decode would drop existing agents
- Changing titles could hide agents from `agent_` search
- Sibling slices may land overlapping contract edits

## Open questions

- None that block this slice. HIGH autonomy resolves remaining design choices in research.md.

## Facts & Assumptions

- [verified] PR 26 contract fields are id, name, purpose, accepts, returns, projectIds, routes, instructions (`packages/contracts/src/threadAgent.ts:29-46`)
- [verified] Main thread title is `AGENT_<NAME>` (`packages/contracts/src/threadAgent.ts:90-93`)
- [verified] Stored profiles decode leniently to null on failure (`packages/contracts/src/threadAgent.ts:60-65`)
- [verified] Title-only agents are detected by `agentNameFromTitle` (`apps/web/src/threadAgents.ts:44-68`)
- [verified] Main threads refuse settle, archive, and delete (`apps/server/src/orchestration-v2/ThreadAgents.ts:18-38`)
- [verified] Projects already carry `repositoryIdentity` (`packages/contracts/src/project.ts:181-185`)
- [partial] Live 0.1.18 still shows many `AGENT_` titled threads — stated in the builder brief; this worktree did not inspect `~/.t3/userdata`
- [unverified] Exact count of title-only agents on Mac Studio — out of scope for this worktree

## Problem Score

| Dimension     | Score (1–5) | Rationale                                                 |
| ------------- | ----------- | --------------------------------------------------------- |
| Impact        | 5           | Unblocks routing, lifecycle, UI, and EQUA Suite port      |
| Confidence    | 5           | Contract, title helper, and setup form verified in source |
| Strategic Fit | 5           | Fleet-board 589 slice 1, requested by Shawn               |

**Total: 15/15**

## Potential Solutions

- Compatible contract extension: add required `type`, optional `repos`, persona title, lenient stored `type`
- Keep AGENT_ titles forever: rejected; Shawn asked for persona names
- Encode type in the title: rejected; type must be a first-class enum

## Publication Checklist

- Required sections present
- Facts tagged
- Score total parseable
- Ready for problem quality gate
