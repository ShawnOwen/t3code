import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { EnvironmentId, ThreadAgentId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  agentNameFromTitle,
  assignedAgentId,
  buildThreadAgentDirectory,
  buildThreadAgentMenuItems,
  isThreadAgentAction,
  matchesThreadAgentFilter,
  resolveThreadAgentFilter,
  threadAgentFilterKey,
  threadAgentMains,
} from "./threadAgents";

const here = EnvironmentId.make("here");
const there = EnvironmentId.make("there");

const thread = (
  id: string,
  agent?: EnvironmentThreadShell["agent"],
  environmentId = here,
  title = id,
) => ({ id: ThreadId.make(id), environmentId, agent, title }) as EnvironmentThreadShell;
const main = (name: string, environmentId = here) =>
  thread(
    `${name}-main`,
    {
      kind: "main",
      id: ThreadAgentId.make(name.toLowerCase()),
      name,
      type: "orchestrator",
      purpose: "",
      accepts: "",
      returns: "",
      projectIds: [],
      routes: [],
    },
    environmentId,
  );
const child = (id: string, environmentId = here) =>
  thread(`${id}-child`, { kind: "child", id: ThreadAgentId.make(id) }, environmentId);

const plain = thread("plain");
const titled = thread("titled", undefined, here, "AGENT_SLACK_FLEET");
const threads = [
  plain,
  titled,
  main("Ops"),
  child("ops"),
  main("Billing"),
  child("removed"),
  child("ops", there),
];
const mains = threadAgentMains(threads);
const matching = (filter: string) =>
  threads
    .filter((candidate) => matchesThreadAgentFilter(candidate, filter, mains))
    .map((candidate) => `${candidate.environmentId}/${candidate.id}`);

describe("agent filter", () => {
  it("separates agents, one agent's sessions, and everything else", () => {
    expect(matching("all")).toHaveLength(threads.length);
    expect(matching("agents")).toEqual([
      "here/titled",
      "here/Ops-main",
      "here/ops-child",
      "here/Billing-main",
    ]);
    expect(matching(threadAgentFilterKey(here, "ops"))).toEqual([
      "here/Ops-main",
      "here/ops-child",
    ]);
    expect(matching("none")).toEqual([
      "here/plain",
      "here/titled",
      "here/removed-child",
      "there/ops-child",
    ]);
  });

  it("shows every session while the chosen agent is missing", () => {
    const ops = threadAgentFilterKey(here, "ops");
    expect(resolveThreadAgentFilter(ops, mains)).toBe(ops);
    expect(resolveThreadAgentFilter(ops, [])).toBe("all");
    expect(resolveThreadAgentFilter("agents", [])).toBe("agents");
  });
});

describe("agent directory", () => {
  it("nests each agent's threads and lists agent-titled threads apart", () => {
    const directory = buildThreadAgentDirectory(threads, mains);
    expect(
      directory.agents.map(({ main, threads }) => [main.id, threads.map(({ id }) => id)]),
    ).toEqual([
      ["Billing-main", []],
      ["Ops-main", ["ops-child"]],
    ]);
    expect(directory.notSetUp).toEqual([{ thread: titled, name: "Slack Fleet" }]);
  });

  it("keeps an agent whose main thread is in another project", () => {
    const { agents } = buildThreadAgentDirectory([plain, child("ops")], mains);
    expect(agents.map(({ main }) => main.agent.name)).toEqual(["Ops"]);
  });

  it.each([
    ["AGENT_SLACK_FLEET_ORCHESTRATOR", "Slack Fleet Orchestrator"],
    ["AGENT BUILDER TEMPLATE - SALT AGENT SDK", "Builder Template"],
    ["AGENT_CALENDAR OPTIMIZER & PRIORITIZER", "Calendar Optimizer & Prioritizer"],
    ["AGENT_TEAM — SALT access, onboarding", "Team"],
    ["AGENT_SHEET_AUDITOR_ SALT | 2027", "Sheet Auditor"],
    ["AGENT_DEVICE_CONNECTIONS_LAN_SSH Track every cable", "Device Connections LAN SSH"],
    ["AGENT_Supabase Operations & PR Handoffs", "Supabase Operations & PR Handoffs"],
    ["AGENT_VENDOR MANAGER https://example.com/x", "Vendor Manager"],
    ["AGENT_TBD LOCATION AND NAME", "TBD Location and Name"],
    ["AGENT_FFM", "FFM"],
    ["AGENT_", null],
    ["AGENT_ — ", null],
    ["Agent bridge handshake", null],
    ["STACKS AGENT ROUTING", null],
  ])("reads an agent name from %s", (title, name) => {
    expect(agentNameFromTitle(title)).toBe(name);
  });
});

describe("agent menu", () => {
  const menu = (target: EnvironmentThreadShell) =>
    buildThreadAgentMenuItems(target, mains).map((item) => [item.id, item.checked ?? false]);

  it("moves a session between its machine's agents, or makes it one", () => {
    expect(menu(plain)).toEqual([
      ["agent:assign:billing", false],
      ["agent:assign:ops", false],
      ["agent:remove", true],
      ["agent:setup", false],
    ]);
    expect(menu(child("ops"))).toEqual([
      ["agent:assign:billing", false],
      ["agent:assign:ops", true],
      ["agent:remove", false],
      ["agent:promote", false],
    ]);
    expect(menu(main("Ops"))).toEqual([
      ["agent:setup", false],
      ["agent:remove", false],
    ]);
    expect(menu(thread("remote", undefined, there))).toEqual([["agent:setup", false]]);
  });

  it("reads the chosen agent back from a menu action", () => {
    const action = "agent:assign:ops";
    expect(isThreadAgentAction(action) && assignedAgentId(action)).toBe("ops");
    expect(assignedAgentId("agent:remove")).toBeNull();
    expect(isThreadAgentAction("archive")).toBe(false);
  });
});
