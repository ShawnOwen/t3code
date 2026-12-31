# Feature Specification: Agent UI filters, persona, convert, and lineage

**Feature Branch**: `t3/builder-t3-agent-ui-filters-lineage`  
**Created**: 2026-12-31  
**Status**: Draft  
**Closed**:  
**Input**: User description: "T3 Code agent UI/UX: filter by agent, task, and durable/running; show agent persona on sessions; convert a normal session to an agent from the thread menu like Move to project; show routing lineage with no broken links."

## Sibling slices

| Slice                   | Spec home                                                                                    | This slice                                                                                |
| ----------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Identity and five types | sibling worktree `t3-agent-identity-types-spequa`, expected `specs/001-agent-identity-types` | Consume persona name, routing ID, and type when present. Do not store the enum.           |
| Lifecycle and tasks     | sibling `t3-agent-lifecycle-tasks-spequa`                                                    | Consume never-settle on durable mains. Render task checkbox vs no settle on durable rows. |
| Routing occupancy       | sibling `t3-agent-routing-occupancy`                                                         | Show routes and missing targets. Do not implement Prime router or builder occupancy.      |
| EQUA Suite port         | later slice                                                                                  | Keep labels and IDs portable: persona, routing ID, type, route `when` + `agentId`.        |

## User Scenarios & Testing

### User Story 1 - See persona without AGENT_ titles (Priority: P1)

A durable agent row shows the persona name, routing ID, and a type badge when the identity slice has stored a type. Child sessions show the owning agent's persona. Titles no longer need an `AGENT_` prefix.

**Why this priority**: This is the visual distinction Shawn asked for.

**Independent Test**: Render a main thread titled without `AGENT_` and a child thread; both show persona and routing ID.

**Acceptance Scenarios**:

1. **Given** a main thread with agent name `Ops` and id `ops`, **When** the sidebar row renders, **Then** the row shows `Ops`, `ops`, and a Durable badge.
2. **Given** a child of that agent, **When** the row renders, **Then** it shows the owning persona and routing ID.
3. **Given** identity has stored type `builder`, **When** the row renders, **Then** a Builder type badge is visible.

---

### User Story 2 - Filter Agent, Task, and Durable (Priority: P1)

The thread filter menu offers Agent, Task, and Durable (running), and still combines with project and environment scope. Agent filter still shows sessions associated with an agent.

**Why this priority**: Shawn currently searches `agent_` because these filters are missing.

**Independent Test**: Unit-test `matchesThreadAgentFilter` for `agents`, `tasks`, and `durable`.

**Acceptance Scenarios**:

1. **Given** mixed threads, **When** Agent is selected, **Then** mains, children, and unset `AGENT_` titles remain, including associated sessions.
2. **Given** mixed threads, **When** Task is selected, **Then** durable mains are hidden and ordinary sessions remain.
3. **Given** mixed threads, **When** Durable is selected, **Then** only durable main threads that are running remain.

---

### User Story 3 - Convert to agent beside Move to project (Priority: P1)

Right-clicking a normal session shows Convert to agent next to Move to project. The action pins the thread, opens the existing setup form, and relies on the main-thread never-settle contract after save. It does not run `pi-agent approve`.

**Independent Test**: Menu builder includes `convert-to-agent` immediately after `move-to-project` for a non-main thread.

**Acceptance Scenarios**:

1. **Given** a normal thread on a server with agents, **When** the menu opens, **Then** Convert to agent appears beside Move to project.
2. **Given** an agent's main thread, **When** the menu opens, **Then** Convert to agent is absent.
3. **Given** Convert to agent, **When** chosen, **Then** the thread is pinned if needed and the setup form opens.

---

### User Story 4 - Routing lineage with no broken links (Priority: P2)

Thread details Lineage shows this session, whether it is a task or durable agent, the owning durable agent, and upstream/downstream routes. A route whose target agent is missing is labeled as missing and is not a dead link.

**Independent Test**: Render lineage for a child with a route to a missing agent ID.

**Acceptance Scenarios**:

1. **Given** a child session, **When** Lineage opens, **Then** the owning durable agent is a working link.
2. **Given** a route to a missing agent, **When** Lineage opens, **Then** the row says the target is missing and is not clickable.

---

### User Story 5 - Task checkbox, durable has none (Priority: P2)

Task threads keep a done/settle checkbox. Durable agent rows have no settle checkbox.

**Independent Test**: `sidebarThreadSupportsSettlement` is false for `agentKind: "main"` and true for ordinary threads.

### Edge Cases

- Unset `AGENT_` titles remain visible under Agent filter as Not set up, and Convert to agent can set them up.
- Missing identity type: show persona and routing ID without a type badge.
- Mobile: durable-agent list chrome is N/A until mobile reads `thread.agent`. Recorded in plan.

## Requirements

### Functional Requirements

- **FR-001**: Sidebar rows MUST show persona name and routing ID for durable mains and their sessions without requiring `AGENT_` in the title.
- **FR-002**: Sidebar rows MUST show a type badge when the agent profile includes a type.
- **FR-003**: Filters MUST include Agent, Task, and Durable (running) in addition to project and environment scope.
- **FR-004**: Agent filter MUST still show sessions associated with an agent.
- **FR-005**: Thread menu MUST offer Convert to agent beside Move to project for non-main threads.
- **FR-006**: Convert to agent MUST pin the thread and open the existing setup form. It MUST NOT run `pi-agent approve`.
- **FR-007**: Lineage MUST show session → task/durable → owning agent → routes, and MUST NOT render a broken clickable link.
- **FR-008**: Task threads MUST keep a settle/done checkbox. Durable mains MUST NOT.
- **FR-009**: New copy MUST be wrapped for i18n. Thread details customization MUST list any new details row.
- **FR-010**: Mobile support MUST be implemented or explicitly recorded as N/A.

### Key Entities

- **Durable agent**: main thread profile with persona `name` and routing `id`.
- **Task session**: any thread that is not a durable main.
- **Route**: `{ when, agentId }` on the main profile.

## Success Criteria

- **SC-001**: Durable rows are identifiable without `AGENT_` titles in unit and browser checks.
- **SC-002**: Agent, Task, and Durable filters return the sets in Story 2.
- **SC-003**: Convert to agent is adjacent to Move to project and opens setup.
- **SC-004**: Missing route targets are labeled, not linked.
- **SC-005**: Durable mains have no settle checkbox; task rows do.
