# Feature Specification: Durable-agent routing occupancy

**Feature Branch**: `t3/builder-t3-agent-routing-occupancy-1`  
**Created**: 2026-12-31  
**Status**: Draft  
**Closed**:  
**Input**: User description: "T3 Code durable-agent routing chain: Prime inbox intake, required agent types, no broken links, builder vacant/busy occupancy, tester-builder loop, merger gate, cleanup back up the chain."

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Prime intake and typed chain (Priority: P1)

An operator configures Prime and the durable chain. Every new work item enters through Prime, is classified and tagged, and the first hop is a predefined router or orchestrator, then a vacant builder.

**Why this priority**: Without a single intake and a typed chain, later occupancy and merge gates have nothing to protect.

**Independent Test**: Configure a valid hierarchy, submit intake at Prime, and observe the work item land on the builder. Submit intake at a non-Prime agent and observe refusal.

**Acceptance Scenarios**:

1. **Given** a complete hierarchy, **When** intake arrives at Prime, **Then** the item is classified, tagged, and assigned to the configured router or orchestrator, then to a vacant builder.
2. **Given** a complete hierarchy, **When** intake names a destination other than Prime, **Then** the server refuses it.
3. **Given** a hierarchy missing a required hop or pointing at an unknown agent, **When** configure or intake runs, **Then** the server refuses it as a broken link.

---

### User Story 2 - Builder occupancy (Priority: P1)

Routers and orchestrators read builder occupancy. Green means vacant and ready. Red means busy. No new work is assigned while red. After merge and cleanup, the builder returns to green.

**Why this priority**: Occupancy is the switch that keeps builders from unbounded load.

**Independent Test**: Assign work to a vacant builder, confirm occupancy is busy, attempt a second assignment and confirm refusal, cleanup, confirm vacant.

**Acceptance Scenarios**:

1. **Given** a vacant builder, **When** work is assigned, **Then** occupancy becomes busy and the snapshot shows red.
2. **Given** a busy builder, **When** another intake would assign that builder, **Then** the assignment is refused.
3. **Given** a busy builder whose work has merged and cleaned up, **When** cleanup finishes, **Then** occupancy is vacant again.

---

### User Story 3 - Tester loop, merger gate, cleanup (Priority: P2)

The tester runs on staging and loops with the builder until the work is production-grade. The merger accepts work only from the tester. Cleanup walks back to the original input.

**Why this priority**: The chain is incomplete without the return path.

**Independent Test**: Advance a work item builder → tester fail → builder → tester pass → merger → cleanup, and confirm occupancy and the original intake id.

**Acceptance Scenarios**:

1. **Given** work on a builder, **When** the builder hands off, **Then** the tester owns it on staging.
2. **Given** tester failure, **When** the tester returns the work, **Then** the builder is busy again with the same work item.
3. **Given** tester pass, **When** the merger is asked to accept, **Then** it accepts only from the tester.
4. **Given** a successful merge, **When** cleanup runs, **Then** the work item records the path back to Prime and the original input, and the builder is vacant.

---

### User Story 4 - Resource caps and portable contract (Priority: P3)

A builder cannot exceed configured worktree and concurrent-job caps. The routing contract is a shared schema Equa Suite can port.

**Why this priority**: Caps stop disk blow-ups; the contract is the port surface.

**Independent Test**: Set `maxWorktrees` to 1, report 2 worktrees, confirm assignment refusal. Decode the contract schema from `packages/contracts`.

**Acceptance Scenarios**:

1. **Given** a builder at its worktree cap, **When** intake would assign it, **Then** the server refuses.
2. **Given** the contracts package, **When** a consumer imports the routing schemas, **Then** hierarchy, occupancy, intake, and work-item shapes decode.

---

### Edge Cases

- Intake with empty classification is refused.
- A builder occupancy write for an unknown builder is refused.
- Merger accept from builder or orchestrator is refused.
- Cleanup of work that has not merged is refused.
- Spawned subagents are recorded as ephemeral task ids on the work item; they are not durable chain nodes.
- Reconfigure is refused while any work item is still open.
- Missing hierarchy refuses intake.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: System MUST accept new durable-agent work only through the configured Prime agent.
- **FR-002**: System MUST classify, tag, decide, and assign each accepted intake.
- **FR-003**: System MUST send the first hop to a configured router or orchestrator, then to a builder.
- **FR-004**: System MUST store hierarchy as configuration with required types `router | orchestrator | builder | tester | merger`.
- **FR-005**: System MUST refuse a hierarchy or hop that leaves a broken link.
- **FR-006**: System MUST expose builder occupancy as `vacant` (green) or `busy` (red).
- **FR-007**: System MUST refuse new builder work while that builder is busy.
- **FR-008**: System MUST return the builder to vacant after merge and cleanup.
- **FR-009**: System MUST enforce builder resource caps for concurrent jobs and worktrees.
- **FR-010**: System MUST keep the tester on staging and loop failed tests back to the builder.
- **FR-011**: System MUST allow merger accept only from the tester after a pass.
- **FR-012**: System MUST record cleanup back to Prime and the original input id.
- **FR-013**: System MUST treat spawned subagents as ephemeral tasks under the durable work item.
- **FR-014**: System MUST persist hierarchy, occupancy, and work items across server restart.
- **FR-015**: Routers and orchestrators MUST be able to read occupancy through MCP and the routing service.
- **FR-016**: The routing contract MUST live in `packages/contracts` for Equa Suite port.

### Key Entities

- **Routing hierarchy**: Prime id, typed nodes, links, resource caps
- **Occupancy**: per-builder vacant/busy, current work id, worktree count
- **Work item**: intake id, classification, tags, chain state, hop history, ephemeral task ids
- **Chain state**: `intake | classified | routed | building | testing | merging | cleanup | complete`

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: 100% of non-Prime intake attempts in tests are refused.
- **SC-002**: 100% of broken-link configurations in tests are refused.
- **SC-003**: A busy builder receives zero additional assignments until cleanup.
- **SC-004**: Merger accept succeeds only after tester pass.
- **SC-005**: Occupancy snapshot lists every configured builder as vacant or busy.
