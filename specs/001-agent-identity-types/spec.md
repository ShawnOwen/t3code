# Feature Specification: Durable agent identity and five types

**Feature Branch**: `t3/builder-t3-agent-identity-types-spequa`  
**Created**: 2026-12-31  
**Status**: Draft
**Closed**:
**Input**: User description: "T3 Code durable agent identity: required type Router|Orchestrator|Builder|Tester|Merger, persona display name separate from routing ID, migrate AGENT_ title-only agents, keep PR 26 main-thread contract."

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Save a durable agent with a required type (Priority: P1)

Shawn sets up a durable agent and must pick exactly one type: Router, Orchestrator, Builder, Tester, or Merger. The form will not save without that choice. Type is independent of parent/child membership.

**Why this priority**: Sibling routing cannot classify work without a required type.

**Independent Test**: Save through the setup form and `t3_agent` with and without `type`; only the typed save succeeds.

**Acceptance Scenarios**:

1. **Given** a new agent form, **When** every PR 26 field is filled and type is empty, **Then** save stays blocked.
2. **Given** a complete form with type Builder, **When** the agent is saved, **Then** the stored profile has `type: "builder"` and keeps id, name, purpose, accepts, returns, projectIds, routes, and instructions.
3. **Given** an existing PR 26 agent with no type, **When** the thread list loads, **Then** the agent still appears and settings require a type before the next save.

---

### User Story 2 - Persona name separate from routing ID (Priority: P1)

A durable agent has a persona display name that does not have to start with `AGENT_`. The routing ID stays stable when the persona is renamed. The main thread title follows the persona name.

**Why this priority**: Shawn asked for names people can read, plus a traceable routing ID.

**Independent Test**: Create an agent named "Release Desk", confirm title is the persona, rename to "Ship Desk", confirm id `release-desk` is unchanged.

**Acceptance Scenarios**:

1. **Given** a new agent named Release Desk, **When** it is saved, **Then** the main thread title is `Release Desk` and the routing ID is `release-desk`.
2. **Given** that agent, **When** the persona is renamed, **Then** routes and child membership still use `release-desk`.
3. **Given** a main thread, **When** title regeneration is requested, **Then** the server still refuses because the title comes from the persona.

---

### User Story 3 - Migrate AGENT_ title-only threads (Priority: P1)

Threads titled `AGENT_…` that were never set up stay in **Not set up**. Setup prefills the persona from the title and requires a type. After setup, the title becomes the persona and the thread is a real agent.

**Why this priority**: Live 0.1.18 still finds standing work by searching `agent_`.

**Independent Test**: A thread titled `AGENT_SLACK_FLEET` with no profile appears as not set up; setup saves a typed agent and retitles to the persona.

**Acceptance Scenarios**:

1. **Given** title `AGENT_SLACK_FLEET` and no agent profile, **When** the directory is built, **Then** the thread is listed under Not set up with name Slack Fleet.
2. **Given** that thread, **When** setup saves with a type, **Then** it becomes a main agent, title is the persona, and settle/archive/delete are refused.
3. **Given** a saved agent whose title is still the old `AGENT_` form of its name, **When** the agent is saved again, **Then** the title becomes the persona name.

---

### User Story 4 - Associate projects and repos (Priority: P2)

An agent keeps PR 26 `projectIds` and may also store repo locators so EQUA Suite can port the association without T3 project IDs.

**Why this priority**: Shawn asked for project and repo association; projects already exist.

**Independent Test**: Save `projectIds` and `repos`; list returns both.

**Acceptance Scenarios**:

1. **Given** linked projects, **When** the agent is saved, **Then** `projectIds` persist as today.
2. **Given** repo locators, **When** the agent is saved, **Then** `repos` persist as canonical keys or remote URLs.
3. **Given** an older profile with no `repos`, **When** it is read, **Then** `repos` is an empty list.

---

### User Story 5 - Portable identity contract (Priority: P2)

`packages/contracts` documents field names, enums, and invariants so EQUA Suite can port the same identity later.

**Why this priority**: Parent asked for formal contracts sibling slices can consume.

**Independent Test**: Contract tests decode the enum, reject unknown types on write, and accept missing type/repos on stored read.

**Acceptance Scenarios**:

1. **Given** the write schema, **When** type is missing or unknown, **Then** decode fails.
2. **Given** a stored PR 26 profile, **When** it is read, **Then** the agent is kept and type may be absent.
3. **Given** `t3_agent` list/save, **When** a typed agent exists, **Then** type and repos travel with the profile.

### Edge Cases

- A name with no Latin letters still gets a generated routing ID.
- Type cannot be an array or a parent/child role.
- Unknown stored type is treated as unset, not as a dropped agent.
- Child threads still store only `{ kind, id }`.
- Title-only `AGENT_` threads remain settleable until they are set up; that lifecycle gap belongs to the lifecycle slice, but identity must not hide them.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: A saved main agent MUST have exactly one `type` from `router | orchestrator | builder | tester | merger`.
- **FR-002**: Setup and `t3_agent` save MUST refuse a profile with no type.
- **FR-003**: `name` is the persona display name and MUST NOT require an `AGENT_` prefix.
- **FR-004**: `id` is the routing ID, fixed at create, and MUST survive persona rename.
- **FR-005**: Main thread title MUST follow the persona name after setup or rename.
- **FR-006**: PR 26 fields MUST remain: id, name, purpose, accepts, returns, projectIds, routes, instructions.
- **FR-007**: Agents MUST keep `projectIds` and MAY store `repos` as portable repo locators.
- **FR-008**: Stored read MUST keep PR 26 agents that lack `type` or `repos`.
- **FR-009**: Title-only `AGENT_` threads MUST stay discoverable until setup.
- **FR-010**: Main threads MUST still refuse settle, archive, and delete.
- **FR-011**: Type MUST be independent of `kind: main | child`.
- **FR-012**: Provider instructions MUST include persona, routing ID, and type when type is known.
- **FR-013**: Contracts MUST document enums, fields, and invariants for EQUA Suite port.
- **FR-014**: Web setup MUST force a type choice. Mobile has no agent setup UI today; it MUST still decode the new fields.

### Key Entities

- **ThreadAgentMain**: durable identity and profile
- **ThreadAgentType**: exclusive enum of five types
- **ThreadAgentId**: routing ID
- **repos**: portable repository locators

## Sibling slices (consume, do not implement here)

| Slice                          | Consumes from this spec                                                           |
| ------------------------------ | --------------------------------------------------------------------------------- |
| Lifecycle / task checkbox      | Durable agents identified by profile, not title; main thread stays never-settle   |
| UI filters / convert / lineage | Persona name, type, routing ID, Not set up `AGENT_` titles                        |
| Routing / occupancy            | Required type; Builder identity stored even though vacant/busy UI is out of scope |
| EQUA Suite port                | Field names, enums, invariants in `contracts/`                                    |

## Success Criteria _(mandatory)_

- **SC-001**: Saving without a type fails in form validation and write-schema decode.
- **SC-002**: A saved agent round-trips type, persona, routing ID, projectIds, and repos.
- **SC-003**: New and renamed main threads use the persona as title.
- **SC-004**: Existing stored agents without type still load.
- **SC-005**: `AGENT_SLACK_FLEET` without a profile still parses to Slack Fleet.
- **SC-006**: Main-thread settle/archive/delete remain refused.
- **SC-007**: Contract tests and affected unit tests pass.
