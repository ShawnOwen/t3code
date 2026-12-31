# UI contract: agent filters, persona, convert, lineage

## Filters

Stored key `t3code:sidebar:agent-filter`:

- `all` — every thread in project/environment scope
- `agents` — mains, their sessions, unset `AGENT_` titles
- `tasks` — threads that are not durable mains
- `durable` — durable mains whose runtime is running
- `none` — hide agent mains and their sessions
- `agent:<environmentId>:<agentId>` — one agent and its sessions

## Convert to agent

Menu id `convert-to-agent`. Visible when agents are supported and the thread is not a main. Action: pin if unpinned, then open the existing setup dialog.

## Lineage

Details section Lineage includes a routing chain:

1. This session
2. Task or Durable
3. Owning durable agent (link) or none
4. Each route: `when` → persona/`agentId`, or missing label
