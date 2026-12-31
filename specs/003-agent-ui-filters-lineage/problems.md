# Problems: agent UI filters and lineage

## Problem Statement

T3 Code still marks durable agents mainly by an `AGENT_` title prefix. PR #26 added persistent agents, filters, and a setup form, but the live UI still hides persona, routing ID, and type. Task sessions look like ordinary threads. Convert-to-agent is buried. Lineage shows parent/child threads without the durable routing chain.

## Facts & Assumptions

- PR #26 is merged on ShawnOwen/t3code. Main threads cannot settle. Agent filter lives on the robot button.
- Identity slice owns required type storage. Lifecycle slice owns never-settle and task-done internals.
- This slice consumes those contracts and changes web/desktop presentation.
- Mobile currently has no durable-agent list chrome (`thread.agent` is unused in `apps/mobile`).
- Live 0.1.18 still shows Settle on `AGENT_` titled rows that were never set up.

## Affected

Shawn and other T3 users who navigate durable agents, task threads, and routing.

## Scope

In: web and desktop sidebar, thread menu, thread details lineage, i18n, docs.
Out: contract enum storage, settle state machine, Prime runtime router, Equa Suite code, `pi-agent approve`.

## Root Causes

1. Durable identity is encoded in titles.
2. Filters split across project scope and a robot menu.
3. Convert is nested under Agent instead of sitting beside Move to project.
4. Lineage is subagent-centric and does not render agent routes.

## Impact

Users cannot tell durable agents from tasks, cannot filter the fleet, and cannot trace intake to a builder without searching `agent_`.

## Assumptions Challenged

- Title prefix is enough. It is not.
- Existing Agents only / Hide agents covers Task and Durable. It does not.

## Success Preconditions

Identity fields may land in a sibling PR. UI must render type when present and remain correct when absent.

## Constraints

hp-lenovo only. Do not install on Mac Studio. Do not merge unless policy requires.

## Stakeholders

Shawn Owen (requester), T3 maintainers, later EQUA Suite port.

## Problem Score

8/10. High user-facing confusion, bounded UI slice.

## Potential Solutions

1. Presentation-only persona, filters, convert, lineage on current PR #26 contract, consuming type when present.
2. Wait for identity and lifecycle PRs before any UI. Rejected: Shawn asked this slice to ship in parallel.

## Problem Score

Confirmed 8/10 after sibling cross-check.
