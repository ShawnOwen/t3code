# Feature Specification: Session lifecycle tasks

**Feature Branch**: `002-session-lifecycle-tasks`
**Created**: 2026-12-31
**Status**: Draft
**Closed**:
**Input**: User description: "T3 Code session lifecycle: durable agents never settle; every other session is a task thread with a done checkbox, definition of done, and archive double-check; snooze/hide is not done."

## Cross-references

- Identity slice: `specs/001-agent-identity-types` (sibling worktree) — durability remains `agent.kind === "main"`
- UI slice: filters, convert-to-agent, lineage — this slice only changes settle/done/archive rules those UIs must honor
- Routing slice: occupancy and handoff — spawned builder/tester sessions are tasks
- Equa port: `equa-port.md` in this directory
- Tracker: https://github.com/ShawnOwen/fleet-board/issues/589
- Baseline: ShawnOwen/t3code PR #26

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Durable agents never settle (Priority: P1)

A durable agent's main thread stays open. The user cannot settle it, enable auto-settle, archive it, delete it, or mark it done.

**Why this priority**: Losing the inbox address breaks routing.

**Independent Test**: Create an agent main and dispatch settle, auto-settle enable, archive, delete, and task complete; each is refused.

**Acceptance Scenarios**:

1. **Given** a thread with `agent.kind === "main"`, **When** the user or client settles, archives, deletes, or marks it done, **Then** the server refuses and the thread stays active.
2. **Given** a thread titled `AGENT_…` with no agent setup, **When** the user opens its menu, **Then** it is a task: settle and done remain available.

---

### User Story 2 - Every other session is a task (Priority: P1)

Ordinary threads, agent child threads, and spawned subagents are tasks. Each has one done checkbox and may already be paired to a GitHub issue.

**Why this priority**: Open work must stay visible until formally finished.

**Independent Test**: Spawn or open a non-main thread, confirm it is classified as a task, and confirm snooze/settle do not set done.

**Acceptance Scenarios**:

1. **Given** a non-main thread, **When** it is listed, **Then** it shows a done checkbox.
2. **Given** a task, **When** the user snoozes, hides, or settles it without checking done, **Then** `taskDoneAt` stays empty.
3. **Given** a task with a linked issue, **When** it is still open, **Then** the issue pairing remains and the task stays not done.

---

### User Story 3 - Done settles and archives (Priority: P1)

Checking done requires a definition of done, then settles and archives the task so it leaves the active list.

**Why this priority**: Done is the only formal close.

**Independent Test**: Complete a task with a definition of done and assert settled, archived, and `taskDoneAt` set.

**Acceptance Scenarios**:

1. **Given** an open task, **When** the user checks done and confirms a definition of done, **Then** the thread is settled, archived, and gone from the active list.
2. **Given** a done task, **When** the user unarchives it, **Then** it reopens as not done.

---

### User Story 4 - Archive double-check (Priority: P1)

Every archive asks for confirmation on web, desktop, and mobile. Cancel leaves the thread unchanged.

**Why this priority**: Archive removes the thread from sidebar and search.

**Independent Test**: Start archive, cancel, assert the thread is still active; confirm, assert archived.

**Acceptance Scenarios**:

1. **Given** a task, **When** the user chooses Archive, **Then** a confirmation appears before the command is sent.
2. **Given** confirmation is cancelled, **When** the dialog closes, **Then** the thread is not archived.

---

### User Story 5 - Convert and remove change settle rules (Priority: P2)

Converting a task to an agent makes it never-settle. Removing the agent returns an open task.

**Why this priority**: Lifecycle must follow identity changes.

**Independent Test**: Convert a settled task to an agent and assert it is active with auto-settle disabled; remove the agent and assert it is a task again.

**Acceptance Scenarios**:

1. **Given** a settled or done task, **When** it becomes an agent main, **Then** it is unsettled, not done, and auto-settle is disabled.
2. **Given** an agent main, **When** the agent is removed, **Then** the thread is a task, remains open, and is not auto-marked done.

### Edge Cases

- Subagents and side chats are tasks; they cannot be agent mains.
- Auto-settle may still move a task to Settled; that is not done.
- Parent archive may still cascade to side chats after the parent archive was confirmed.
- Agent child threads remain tasks even while assigned to an agent.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: A durable agent is a thread with `agent.kind === "main"`. Title prefix is not durability.
- **FR-002**: Durable mains refuse settle, auto-settle enable, archive, delete, and task complete.
- **FR-003**: Every non-main session is a task, including subagents and unset-up `AGENT_` titles.
- **FR-004**: A task stays not done while snoozed, hidden, settled, or running in the background.
- **FR-005**: Checking done requires a non-empty definition of done, then sets `taskDoneAt`, settles, and archives.
- **FR-006**: Done tasks leave the active list because they are archived.
- **FR-007**: Unarchive clears done and reopens the task.
- **FR-008**: Archive always requires a client double-check before dispatch.
- **FR-009**: Converting a task to an agent main unsets done/settled and disables auto-settle.
- **FR-010**: Removing an agent returns the thread to an open task and does not mark it done.
- **FR-011**: Optional GitHub issue links remain the pairing unit; a task does not require an issue to be tracked.
- **FR-012**: Equa Suite portable invariants are listed in `equa-port.md`.

### Key Entities

- **Durable agent main**: never-settle inbox thread
- **Task thread**: any non-main session with done state and optional issue links
- **Definition of done**: user-confirmed completion text stored on the thread

## Success Criteria _(mandatory)_

- **SC-001**: Agent main settle/archive/delete/done commands fail in server tests
- **SC-002**: Non-main `AGENT_` titled threads still offer task actions
- **SC-003**: Snooze and settle leave `taskDoneAt` null
- **SC-004**: Task complete sets done, settled, and archived
- **SC-005**: Archive confirmation is required on web and mobile
- **SC-006**: Convert/remove agent tests cover settle-rule changes
- **SC-007**: `equa-port.md` lists portable invariants

## Assumptions

- Settle remains a visibility action distinct from done
- Existing issue links are sufficient pairing
- HIGH autonomy: durability is agent main membership, not title
