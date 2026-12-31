# Problems: durable-agent routing occupancy

## Context

T3 Code persistent agents (PR #26) keep one main thread and optional `{when, agentId}` routes. Live work still arrives as titled `AGENT_` threads. There is no Prime inbox, no required place in a Router → Orchestrator → Builder ↔ Tester → Merger chain, and no vacant/busy switch that stops new work from landing on a builder that is already locked on.

## Problem

Work can enter anywhere, skip hops, and pile onto a builder that is already busy, so the routing chain has broken links and builders can exhaust disk, worktrees, and tokens.

## Affected Parties

- Shawn Owen and other T3 operators who run durable agents
- Router and orchestrator agents that must see occupancy before assigning work
- Builder, tester, and merger agents in the delivery chain
- Equa Suite, which will port this contract later
- Sibling Spequa slices for identity, lifecycle, UI, and the port matrix

## Scope & Quantification

- One environment holds the routing hierarchy, occupancy map, and open work items
- Five durable types: router, orchestrator, builder, tester, merger
- Frequency: every intake that should become durable-agent work
- Severity: high — unbounded builder load jams the rest of the chain
- Boundary: this slice owns routing and occupancy. Identity setup UX, never-settle checkboxes, sidebar chrome, and Equa Suite implementation are sibling or later work

## Root Cause Analysis

- Symptom: intake is a thread send to whichever agent the caller names
- Cause: routes are free-text hints on a profile, not a configured chain
- Cause: builders have no occupancy bit that routers can read
- Cause: tester/merger handoff is convention, not a gate
- Five whys: no Prime → no classify/assign contract → hops can be skipped → busy builders still look available → cleanup never returns the builder to vacant
- Unknowns: identity slice may later store type on the agent profile; this slice stores type on the routing node so the chain can ship first

## Impact Assessment

- User: work disappears into the wrong thread or stalls on an overloaded builder
- Operational: worktrees and disk grow without a cap
- Technical: later UI lineage cannot draw a chain that the server does not store
- Portability: Equa Suite has no contract to copy

## Assumptions Challenged

- "Optional routes are enough" — they do not force Prime intake or occupancy
- "The builder can refuse work itself" — routers must see the switch before they send
- "Cleanup is the builder's private business" — the brief requires cleanup back to the original input

## Goals

- All intake enters through Prime, then classify, tag, decide, assign
- First hop is a predefined router or orchestrator, then a builder
- Chain is configuration: Router → Orchestrator → Builder ↔ Tester → Merger → cleanup to the original input
- No broken links
- Builder occupancy is green vacant / red busy; no new work while red
- After merge and cleanup, occupancy returns to green
- Builder resource caps
- Tester lives on staging and loops with the builder
- Merger accepts work only from the tester
- Portable routing contract for Equa Suite

## Success Preconditions

- Persistent agents from PR #26 remain the durable endpoints
- Hierarchy is stored as configuration, not inferred from titles
- Occupancy is readable without starting a builder turn

## Constraints

- hp-lenovo only; Mac Studio disk is under the 60 GB floor
- Contracts stay in `packages/contracts`
- Server work is an Effect service
- Do not implement sidebar occupancy lights in this slice
- Do not merge the PR in this builder run
- Identity types are consumed as routing-node types until the identity slice lands profile `type`

## Non-goals

- Agent setup form requiring a type (identity slice)
- Never-settle and task checkboxes (lifecycle slice)
- Filters, convert-to-agent, lineage chrome (UI slice)
- Equa Suite implementation (port slice)
- Deterministic router replacing the model (long-term; this slice ships the matching engine as code)

## Stakeholder Validation

- Shawn's 2026-12-31 brief on parent thread `1447c5d3-1e3f-4396-a19d-ddac07185509` is the authority
- Tracker #589 lists this slice as routing and occupancy
- Sibling builders were launched in parallel; merge order is identity, lifecycle, routing, UI, port

## Risks

- Identity slice may add a profile `type` that must later join routing nodes
- File-backed routing state is environment-local; linked environments each keep their own chain
- MCP tool text changes need evals; paid evals may be skipped and recorded

## Open questions

- None that block HIGH-autonomy resolution. Type lives on routing nodes until identity adds profile type.

## Facts & Assumptions

- [verified] Persistent agents store optional routes `{when, agentId}` (`packages/contracts/src/threadAgent.ts:23-39`)
- [verified] Saving an agent refuses a route to a missing agent or to itself (`apps/server/src/orchestration-v2/ThreadAgents.ts:90-99`)
- [verified] `t3_agent` lists agents and can save a profile (`apps/server/src/mcp/toolkits/thread/tools.ts:189-217`)
- [verified] PR #26 is merged on ShawnOwen/t3code (`feat: persistent agents with one main thread, setup and filters`)
- [verified] Claude routing builder produced no work; this Grok worktree owns the slice
- [partial] Identity slice will require one type per durable agent — requested in #589, not yet on this branch
- [unverified] Live Prime owners in Mac Studio `owners.json` — that path is on Mac Studio; this run stays on hp-lenovo

## Problem Score

| Dimension     | Score (1–5) | Rationale                                                                                  |
| ------------- | ----------- | ------------------------------------------------------------------------------------------ |
| Impact        | 5           | Unbounded builder intake jams the durable-agent chain                                      |
| Confidence    | 4           | Code shows free-text routes and no occupancy; live Prime owners were not read on this host |
| Strategic Fit | 5           | Slice 4 of #589 and the Equa Suite port                                                    |

**Total: 14/15**

## Potential Solutions

- Configure a typed hierarchy with Prime intake, occupancy, tester/builder loop, merger gate, and cleanup
- Keep using free-text `routes` only — rejected: cannot enforce occupancy or no-broken-links
- Put occupancy only in the UI — rejected: routers and orchestrators need an API

## Publication Checklist

- Required sections present
- Facts tagged
- Problem Score totals 14/15, above threshold 9
- Ready for problem quality gate and spequafy
