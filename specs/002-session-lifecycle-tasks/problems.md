# Problem Framing: Session lifecycle for durable agents and task threads

## Context

T3 Code currently treats most conversations as threads that can settle, snooze, or archive. PR #26 made a persistent agent's main thread refuse settle, archive, and delete. Live UI still offers Settle on `AGENT_` titled threads that were never set up as agents. Task sessions have no formal done checkbox or definition of done. Snooze and settle hide work without proving it is finished. Shawn asked for this lifecycle slice so durable agents stay open forever and every other session is a tracked task. Tracker: fleet-board #589. Cross-reference identity (001), UI filters, routing, and Equa Suite port.

## Problem

Durable agent identity is still easy to confuse with a title prefix, and ordinary sessions can disappear from the active list through settle, snooze, or archive without a formal done check. Until a task is checked done, hide and background work must not count as completion.

## Affected Parties

- Shawn Owen and other T3 Code users running durable agents
- Builder, tester, and merger sessions that spawn subagents
- Web, desktop, and mobile clients
- Equa Suite, which will port these invariants later
- Orchestration, contracts, and client-runtime maintainers

## Scope & Quantification

- In scope: never-settle durable mains; task checkbox; definition of done; done settles and archives; archive double-check; convert-to-agent and remove-agent settle rules; Equa portable invariants
- Out of scope: five agent types, routing occupancy, convert-to-agent Pi template UX beyond settle rules, Equa implementation
- Frequency: every session create, settle, snooze, archive, agent setup, and agent removal
- Severity: high — accidental settle of a durable inbox loses the routing address; unfinished tasks vanish from the active list

## Root Cause Analysis

- Symptom: Settle appears on `AGENT_` titled threads that are not agents
- Cause: durability is stored as `thread.agent.kind === "main"`, but titles were used as a social convention before PR #26
- Symptom: snooze/settle hide unfinished work
- Cause: settle means "done for now" and archive confirmation defaults off (`confirmThreadArchive` default false)
- Five whys: sessions were chats, not tasks; agents were titles; done was inferred from inactivity or PR merge; archive was a convenience hide; no definition of done existed
- Unknowns: none blocking this slice

## Impact Assessment

- User: cannot trust the active list as an open-task list
- Operational: durable inboxes can be confused with titled tasks
- Technical: settle, archive, and agent membership already exist; this slice formalizes their relationship
- Portability: Equa Suite needs the same invariants without T3 UI chrome

## Assumptions Challenged

- "`AGENT_` title means durable" — false after PR #26; only `agent.kind === "main"` is durable
- "Settle means done" — false; settle is visibility, done is a formal check
- "Snooze is a pause that can stand in for done" — false
- "Archive confirmation can stay optional" — false for this slice

## Goals

- Durable agent mains never settle and cannot be set to settle
- Every other session is one task / one checkbox, optionally paired to a GitHub issue
- Open until formally checked done
- Done settles, archives, and leaves the active list
- Archive requires double-check
- Convert and remove agent update settle rules
- Portable invariants for Equa Suite

## Success Preconditions

- PR #26 agent main refusal remains in force
- Contracts can add optional task fields without breaking older readers
- Web, desktop, and mobile can share confirmation and done commands

## Constraints

- Work on hp-lenovo only
- Do not merge unless policy requires
- Do not implement identity types, routing occupancy, or Equa product code in this slice
- Server stays authoritative
- No writes to `~/.t3/userdata`

## Non-goals

- Required agent types Router/Orchestrator/Builder/Tester/Merger
- Prime intake routing chain
- Convert session UI beyond settle-rule changes
- Changing GitHub issue tracker product behavior beyond optional pairing already on threads

## Stakeholder Validation

- Requested by Shawn Owen in T3 thread 1447c5d3-1e3f-4396-a19d-ddac07185509
- Tracker issue fleet-board #589 slice 2
- Baseline PR #26 merged
- No remaining stakeholder questions that block HIGH-autonomy resolution

## Risks

- Adding required archive confirmation changes a default users could previously skip
- Optional task fields must not inflate list payloads when unused
- Auto-settle must not be mistaken for done

## Open questions

- None remaining after codebase research; autonomy HIGH resolved the rest in spec.md

## Facts & Assumptions

- Fact: agent mains already refuse settle, archive, and delete (`ThreadAgents.ts`)
- Fact: `confirmThreadArchive` defaults to false
- Fact: threads can already link GitHub issues
- Fact: subagents cannot be agent mains
- Assumption: settle may remain as a visibility action that is not done
- Assumption: `AGENT_` titled threads without agent setup are tasks

## Problem Score

- Impact: 3
- Urgency: 3
- Clarity: 3
- Feasibility: 3
- Alignment: 3
- Total: 15/15

## Potential Solutions

- Keep settle as visibility; add done checkbox that settles and archives
- Treat only `agent.kind === "main"` as durable
- Force archive confirmation on every client
- Record definition of done on the thread

## Publication Checklist

- Required sections present
- Score present
- Ready for problem quality gate
