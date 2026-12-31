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
  threadAgentRouteTargets,
  threadSessionKind,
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
    expect(matching("tasks")).toEqual([
      "here/plain",
      "here/titled",
      "here/ops-child",
      "here/removed-child",
      "there/ops-child",
    ]);
  });

  it("keeps only running durable mains in the durable filter", () => {
    const running = {
      ...main("Ops"),
      runtime: { status: "running" },
    } as EnvironmentThreadShell;
    const idle = main("Billing");
    const pool = [plain, running, idle, child("ops")];
    const poolMains = threadAgentMains(pool);
    expect(
      pool
        .filter((candidate) => matchesThreadAgentFilter(candidate, "durable", poolMains))
        .map((candidate) => candidate.id),
    ).toEqual(["Ops-main"]);
  });

  it("shows every session while the chosen agent is missing", () => {
    const ops = threadAgentFilterKey(here, "ops");
    expect(resolveThreadAgentFilter(ops, mains)).toBe(ops);
    expect(resolveThreadAgentFilter(ops, [])).toBe("all");
    expect(resolveThreadAgentFilter("agents", [])).toBe("agents");
    expect(resolveThreadAgentFilter("tasks", [])).toBe("tasks");
    expect(resolveThreadAgentFilter("durable", [])).toBe("durable");
  });
});

describe("session kind and routes", () => {
  it("classifies durable mains, agent sessions, and tasks without an AGENT_ title", () => {
    expect(threadSessionKind(main("Ops"))).toBe("durable");
    expect(threadSessionKind(child("ops"))).toBe("agent-session");
    expect(threadSessionKind(plain)).toBe("task");
    expect(threadSessionKind(titled)).toBe("agent-session");
  });

  it("labels a missing route target instead of inventing a main thread", () => {
    const routed = thread("Ops-main", {
      kind: "main",
      id: ThreadAgentId.make("ops"),
      name: "Ops",
      purpose: "",
      accepts: "",
      returns: "",
      projectIds: [],
      routes: [{ when: "needs billing", agentId: ThreadAgentId.make("billing") }],
    });
    const targets = threadAgentRouteTargets(routed, threadAgentMains([routed]));
    expect(targets).toEqual([{ when: "needs billing", agentId: "billing", main: null }]);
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
