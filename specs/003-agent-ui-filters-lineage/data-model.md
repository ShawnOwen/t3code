# Data model (consumed, not stored)

This slice stores no new fields.

| Entity        | Source                                         | UI use                                                  |
| ------------- | ---------------------------------------------- | ------------------------------------------------------- |
| Durable main  | `thread.agent.kind === "main"`                 | Persona `name`, routing `id`, optional `type`, `routes` |
| Agent session | `thread.agent.kind === "child"`                | Owning main via `agent.id`                              |
| Task session  | `thread.agent` absent or child                 | Task checkbox                                           |
| Route         | `{ when, agentId }`                            | Downstream lineage                                      |
| Missing route | `agentId` with no main on the same environment | Labeled, not linked                                     |

Optional type is read if present on the profile object. Absence is valid until the identity slice lands.
