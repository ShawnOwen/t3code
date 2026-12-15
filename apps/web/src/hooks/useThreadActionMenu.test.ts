import {
  AuthOrchestrationOperateScope,
  AuthSettingsWriteScope,
  EnvironmentId,
  ThreadId,
  type ContextMenuItem,
} from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { ThreadActionMenuId } from "../components/threadActionMenu.logic";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

const state = vi.hoisted(() => ({
  granted: new Set<string>(),
  destinations: [] as string[],
  effects: [] as string[],
  moveSupported: false,
  scratchMoveSupported: false,
  projectId: "project",
  worktreePath: null as string | null,
  projectWriteGranted: false,
  latestRun: null as { readonly status: string; readonly completedAt: string | null } | null,
  completed: deferred<void>(),
  show: vi.fn<
    (
      items: ReadonlyArray<ContextMenuItem<ThreadActionMenuId>>,
      position: { x: number; y: number },
    ) => Promise<ThreadActionMenuId | null>
  >(),
}));

function recordEffect(action: string) {
  state.effects.push(action);
  state.completed.resolve();
}

vi.mock("../components/MoveThreadDialog", () => ({
  openMoveThreadDialog: (
    _thread: unknown,
    _projects: unknown,
    destinations: { id: string }[],
    move: (project: unknown) => void,
  ) => {
    state.destinations = destinations.map((project) => project.id);
    move(destinations.at(-1));
  },
}));
vi.mock("../components/CustomSnoozeDialog", () => ({ requestCustomSnooze: vi.fn() }));
vi.mock("react", () => ({
  useCallback: (callback: unknown) => callback,
  useMemo: (factory: () => unknown) => factory(),
}));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ navigate: async () => recordEffect("project-settings") }),
}));
vi.mock("../state/session", () => ({
  readEnvironmentScope: (environmentId: string, scope: string) =>
    state.granted.has(environmentId) &&
    (scope === AuthOrchestrationOperateScope ||
      (scope === AuthSettingsWriteScope && state.projectWriteGranted)),
  readEnvironmentScopeDenied: (environmentId: string) => !state.granted.has(environmentId),
}));
vi.mock("../state/entities", () => ({
  readEnvironmentServerConfigLoaded: () => true,
  readEnvironmentSupportsAutoSettleOptOut: () => true,
  readAgentMainThreads: () => [],
  readEnvironmentSupportsThreadAgents: () => true,
  readEnvironmentSupportsThreadProjectMove: () => state.moveSupported,
  readEnvironmentSupportsThreadProjectMoveFromScratch: () => state.scratchMoveSupported,
  readThreadShell: () => ({
    id: "thread",
    environmentId: "secondary",
    projectId: state.projectId,
    title: "Thread",
    branch: "main",
    worktreePath: state.worktreePath,
    lineage: { parentThreadId: null },
    runtime: null,
    latestRun: state.latestRun,
  }),
  useProjects: () => [
    { id: "project", environmentId: "secondary", title: "Project", workspaceRoot: "/project" },
    { id: "destination", environmentId: "secondary", title: "Destination", workspaceRoot: "/dest" },
    { id: "remote", environmentId: "primary", title: "Remote", workspaceRoot: "/remote" },
    { id: "archived", environmentId: "secondary", archivedAt: "2026-11-28T00:00:00Z" },
    { id: "scratch", environmentId: "secondary", isScratch: true },
  ],
}));
vi.mock("../state/environments", () => ({ usePrimaryEnvironmentId: () => "primary" }));
vi.mock("../state/threads", () => ({ threadEnvironment: { updateMetadata: "metadata" } }));
vi.mock("../state/use-atom-command", () => ({
  useAtomCommand: () => async () => {
    recordEffect("metadata");
    return AsyncResult.success(undefined);
  },
}));
vi.mock("../localApi", () => ({
  readLocalApi: () => ({
    contextMenu: { show: state.show, close: () => {} },
    dialogs: {
      confirm: async () => {
        recordEffect("confirm");
        return false;
      },
    },
  }),
}));
vi.mock("@t3tools/client-runtime/state/project-grouping", () => ({
  deriveLogicalProjectKeyFromSettings: () => "project",
  derivePhysicalProjectKey: () => "project",
  selectProjectGroupingSettings: () => ({}),
}));
vi.mock("../sidebarProjectGrouping", () => ({
  buildPhysicalToLogicalProjectKeyMap: () => new Map(),
}));
vi.mock("../uiStateStore", () => ({
  useUiStateStore: (select: (store: unknown) => unknown) =>
    select({
      markThreadUnread: () => recordEffect("mark-unread"),
    }),
}));
vi.mock("../components/ui/toast", () => ({
  stackedThreadToast: (toast: unknown) => toast,
  toastManager: { add: () => state.completed.resolve() },
}));
vi.mock("../components/Sidebar.snooze", () => ({
  resolveSnoozePresets: () => [
    { id: "hour", label: "In 1 hour", whenLabel: "3 PM", snoozedUntil: "2099-01-01T00:00:00Z" },
  ],
  snoozeWakeDescription: () => "later",
}));
vi.mock("./useCopyToClipboard", () => ({
  useCopyToClipboard: () => ({ copyToClipboard: () => recordEffect("copy") }),
}));
vi.mock("./useHandleNewThread", () => ({
  useNewThreadHandler: () => async () => recordEffect("draft"),
}));
vi.mock("./useSettings", () => ({
  useClientSettings: (select: (settings: unknown) => unknown) =>
    select({
      confirmThreadDelete: true,
      confirmThreadArchive: true,
      timestampFormat: "12-hour",
    }),
}));
vi.mock("./useThreadAgentActions", () => ({
  useThreadAgentActions: () => async (_thread: unknown, action: string) => recordEffect(action),
}));
vi.mock("./useThreadActions", () => ({
  canTurnThreadIntoProject: () => false,
  useThreadActions: () =>
    Object.fromEntries(
      [
        "markThreadUnread",
        "settleThread",
        "unsettleThread",
        "snoozeThread",
        "unsnoozeThread",
        "pinThread",
        "confirmAndUnpinThread",
        "archiveThread",
        "deleteThread",
        "moveThreadToProject",
      ].map((action) => [
        action,
        async () => {
          recordEffect(action === "markThreadUnread" ? "mark-unread" : action);
          return AsyncResult.success(undefined);
        },
      ]),
    ),
}));

import { useThreadActionMenu } from "./useThreadActionMenu";

const target = {
  environmentId: EnvironmentId.make("secondary"),
  threadId: ThreadId.make("thread"),
};
const position = { x: 10, y: 20 };
const createMenu = (options: { readonly onFind?: (threadRef: typeof target) => void } = {}) =>
  useThreadActionMenu({
    threadRef: target,
    projectCwd: "/project",
    onStartRename: () => recordEffect("rename"),
    onFind: options.onFind,
    canShareWithGuest: false,
  });

beforeEach(() => {
  state.granted = new Set(["primary"]);
  state.effects = [];
  state.latestRun = null;
  state.moveSupported = false;
  state.scratchMoveSupported = false;
  state.projectId = "project";
  state.worktreePath = null;
  state.projectWriteGranted = false;
  state.completed = deferred<void>();
  state.show.mockReset().mockResolvedValue(null);
});

describe("thread menu permissions", () => {
  it.each(["rename", "regenerate-title", "delete", "pin", "settle", "archive"] as const)(
    "%s rechecks after the native menu closes",
    async (action) => {
      state.granted.add("secondary");
      const choice = deferred<ThreadActionMenuId | null>();
      state.show.mockReturnValue(choice.promise);
      createMenu().openMenu(position);
      state.granted.delete("secondary");
      choice.resolve(action);
      await state.completed.promise;
      expect(state.effects).toEqual([]);
    },
  );

  it("offers find only to a header that can open it, without task permission", async () => {
    createMenu().openMenu(position);
    expect(state.show.mock.calls[0]![0].some((item) => item.id === "find")).toBe(false);
    state.show.mockResolvedValue("find");
    const onFind = vi.fn(() => recordEffect("find"));
    createMenu({ onFind }).openMenu(position);
    await state.completed.promise;
    const items = state.show.mock.calls[1]![0];
    expect(items[0]).toMatchObject({ id: "find", label: "Find in thread" });
    expect(items[0]?.disabled).not.toBe(true);
    expect(state.effects).toEqual(["find"]);
    expect(onFind).toHaveBeenCalledExactlyOnceWith(target);
  });
});

describe("thread menu project moves", () => {
  it("offers only eligible projects on the thread's environment", async () => {
    state.moveSupported = true;
    state.projectWriteGranted = true;
    state.granted.add("secondary");
    const menu = createMenu().readMenu()!;
    expect(menu.items.find((item) => item.id === "move-to-project")).toMatchObject({
      disabled: false,
    });
    expect(menu.items.find((item) => item.id === "move-to-project")?.children).toBeUndefined();
    await menu.run("move-to-project");
    expect(state.destinations).toEqual(["destination"]);
    expect(state.effects).toEqual(["moveThreadToProject"]);
  });

  it("offers an existing project for a No project thread with its own folder", async () => {
    state.moveSupported = true;
    state.scratchMoveSupported = true;
    state.projectWriteGranted = true;
    state.granted.add("secondary");
    state.projectId = "scratch";
    state.worktreePath = "/scratch/thread";

    const menu = createMenu().readMenu()!;
    expect(menu.items.find((item) => item.id === "move-to-project")).toMatchObject({
      disabled: false,
    });
    expect(menu.items.find((item) => item.id === "move-to-project")?.children).toBeUndefined();
    await menu.run("move-to-project");
    expect(state.destinations).toEqual(["project", "destination"]);
    expect(state.effects).toEqual(["moveThreadToProject"]);
  });

  it("keeps the move hidden for worktrees and for scratch threads on older hosts", () => {
    state.moveSupported = true;
    state.projectWriteGranted = true;
    state.granted.add("secondary");
    state.projectId = "scratch";
    state.worktreePath = "/scratch/thread";
    const hasMove = () =>
      createMenu()
        .readMenu()
        ?.items.some((item) => item.id === "move-to-project");
    expect(hasMove()).toBe(false);

    state.scratchMoveSupported = true;
    state.projectId = "project";
    state.worktreePath = "/project/worktree";
    expect(hasMove()).toBe(false);
  });

  it("hides moves when the connection cannot change project settings", () => {
    state.moveSupported = true;
    state.granted.add("secondary");
    expect(
      createMenu()
        .readMenu()
        ?.items.some((item) => item.id === "move-to-project"),
    ).toBe(false);
  });

  it("hides moves when the host lacks the capability", () => {
    state.granted.add("secondary");
    state.projectWriteGranted = true;
    expect(
      createMenu()
        .readMenu()
        ?.items.some((item) => item.id === "move-to-project"),
    ).toBe(false);
  });
});

describe("thread menu mark unread", () => {
  it.each([
    ["completed", true],
    ["interrupted", false],
    ["cancelled", false],
  ] as const)("a %s latest run offers Mark unread: %s", (status, offered) => {
    // A stopped run never shows Done, so marking it unread would change nothing.
    state.latestRun = { status, completedAt: "2026-01-01T00:00:00.000Z" };
    createMenu().openMenu(position);
    const items = state.show.mock.calls[0]![0];
    expect(items.some((item) => item.id === "mark-unread")).toBe(offered);
  });
});
