import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import type { ContextMenuSource, ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { attachSidebarTree } from "../../lib/sidebarTree";
import type { ThreadAgentDirectory, ThreadAgentMainShell } from "../../threadAgents";
import { useUiStateStore } from "../../uiStateStore";
import { ProjectFavicon } from "../ProjectFavicon";
import { resolveThreadLastVisitedAt, resolveThreadStatusPill } from "../Sidebar.logic";
import { Button } from "../ui/button";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { RelativeTimeLabel } from "./SidebarThreadRow";

interface RowActions {
  readonly activeThreadKey: string | null;
  readonly projectOf: (thread: EnvironmentThreadShell) => EnvironmentProject | null;
  readonly onOpen: (threadRef: ScopedThreadRef) => void;
  readonly onContextMenu: (
    threadRef: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}

export type SidebarAgentRow =
  | { readonly kind: "agent"; readonly thread: ThreadAgentMainShell; readonly threadCount: number }
  | {
      readonly kind: "thread";
      readonly thread: EnvironmentThreadShell;
      readonly parentKey: string;
    }
  | { readonly kind: "not-set-up"; readonly thread: EnvironmentThreadShell; readonly name: string };

/** The rows on screen, in order. A closed agent or section still shows the open thread. */
export function sidebarAgentRows(
  directory: ThreadAgentDirectory,
  view: {
    readonly expandedAgents: ReadonlySet<string>;
    readonly notSetUpExpanded: boolean;
    readonly activeThreadKey: string | null;
  },
): ReadonlyArray<SidebarAgentRow> {
  const isActive = (thread: EnvironmentThreadShell) => threadKeyOf(thread) === view.activeThreadKey;
  return [
    ...directory.agents.flatMap(({ main, threads }): SidebarAgentRow[] => {
      const parentKey = threadKeyOf(main);
      const expanded = view.expandedAgents.has(parentKey);
      return [
        { kind: "agent", thread: main, threadCount: threads.length },
        ...threads
          .filter((thread) => expanded || isActive(thread))
          .map((thread) => ({ kind: "thread" as const, thread, parentKey })),
      ];
    }),
    ...directory.notSetUp
      .filter(({ thread }) => view.notSetUpExpanded || isActive(thread))
      .map((entry) => ({ kind: "not-set-up" as const, ...entry })),
  ];
}

/** Every agent with its purpose and open threads, then the threads only titled like an agent. */
export function SidebarAgentDirectory({
  rows,
  agentCount,
  notSetUpCount,
  expandedAgents,
  onToggleAgent,
  notSetUpExpanded,
  onToggleNotSetUp,
  canSetUp,
  onSetUp,
  ...actions
}: RowActions & {
  readonly rows: ReadonlyArray<SidebarAgentRow>;
  readonly agentCount: number;
  readonly notSetUpCount: number;
  readonly expandedAgents: ReadonlySet<string>;
  readonly onToggleAgent: (mainThreadKey: string) => void;
  readonly notSetUpExpanded: boolean;
  readonly onToggleNotSetUp: () => void;
  readonly canSetUp: (thread: EnvironmentThreadShell) => boolean;
  readonly onSetUp: (threadRef: ScopedThreadRef) => void;
}) {
  const gt = useGT();
  const renderRow = (row: SidebarAgentRow) => {
    const key = threadKeyOf(row.thread);
    if (row.kind === "thread") {
      return <Row key={key} {...actions} {...row} label={row.thread.title} />;
    }
    if (row.kind === "not-set-up") {
      return (
        <Row
          key={key}
          {...actions}
          thread={row.thread}
          label={row.name}
          trailing={
            canSetUp(row.thread) ? (
              <Button
                size="xs"
                variant="outline"
                className="relative z-1 shrink-0"
                aria-label={gt("Set up {name} as an agent", { name: row.name })}
                onClick={() => onSetUp(scopeThreadRef(row.thread.environmentId, row.thread.id))}
              >
                <T>Set up</T>
              </Button>
            ) : undefined
          }
        />
      );
    }
    const { name, purpose } = row.thread.agent;
    const expanded = expandedAgents.has(key);
    return (
      <Row
        key={key}
        {...actions}
        thread={row.thread}
        label={name}
        detail={purpose}
        accessory={
          row.threadCount === 0 ? null : (
            <button
              type="button"
              aria-expanded={expanded}
              aria-label={gt("Threads of {agent}", { agent: name })}
              onClick={() => onToggleAgent(key)}
              className="relative z-1 flex shrink-0 cursor-pointer items-center gap-0.5 rounded-sm text-2xs text-sidebar-muted-foreground tabular-nums outline-none after:absolute after:-inset-1.5 hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {gt("{count, plural, one {{count} thread} other {{count} threads}}", {
                count: row.threadCount,
              })}
              <ChevronDownIcon
                aria-hidden
                className={cn("size-3 transition-transform", !expanded && "-rotate-90")}
              />
            </button>
          )
        }
      />
    );
  };
  return (
    <ul ref={attachSidebarTree} role="presentation" className="flex flex-col gap-px">
      {agentCount > 0 ? <SidebarCountHeading label={gt("Agents")} count={agentCount} /> : null}
      {rows.filter((row) => row.kind !== "not-set-up").map(renderRow)}
      {notSetUpCount > 0 ? (
        <li className="list-none not-first:mt-2">
          <CollapsibleSectionHeader
            data-sidebar-row="shelf:agents-not-set-up"
            expanded={notSetUpExpanded}
            onClick={onToggleNotSetUp}
            accessory={<span className="font-normal tabular-nums">{notSetUpCount}</span>}
          >
            <T>Not set up</T>
          </CollapsibleSectionHeader>
        </li>
      ) : null}
      {rows.filter((row) => row.kind === "not-set-up").map(renderRow)}
    </ul>
  );
}

/** Names a group of rows in a list that has other groups. */
export function SidebarCountHeading({
  label,
  count,
}: {
  readonly label: string;
  readonly count: number;
}) {
  return (
    <li
      role="presentation"
      className="flex h-8 list-none items-center justify-between gap-2 px-2 text-xs font-medium text-sidebar-muted-foreground not-first:mt-2"
    >
      <span className="min-w-0 truncate">{label}</span>
      <span className="font-normal tabular-nums">{count}</span>
    </li>
  );
}

function threadKeyOf(thread: EnvironmentThreadShell): string {
  return scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
}

/** The open button covers the row, so the row's own controls can sit beside it. */
function Row({
  thread,
  label,
  detail,
  accessory,
  trailing,
  parentKey,
  activeThreadKey,
  projectOf,
  onOpen,
  onContextMenu,
}: RowActions & {
  readonly thread: EnvironmentThreadShell;
  readonly label: string;
  readonly detail?: string;
  readonly accessory?: ReactNode;
  readonly trailing?: ReactNode;
  readonly parentKey?: string;
}) {
  const messages = useMessages();
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const key = scopedThreadKey(threadRef);
  const localVisit = useUiStateStore((state) => state.threadLastVisitedAtById[key]);
  const status = resolveThreadStatusPill({
    thread: {
      ...thread,
      lastVisitedAt: resolveThreadLastVisitedAt(thread.lastVisitedAt, localVisit),
    },
  });
  const statusLabel = status ? messages(status.label) : null;
  const isActive = key === activeThreadKey;
  const project = projectOf(thread);
  return (
    <li
      className={cn(
        "relative flex list-none items-start gap-2.5 rounded-md px-2.5 py-1.5 text-sm",
        parentKey !== undefined && "ms-4.5 rounded-s-none border-s border-sidebar-border ps-4 py-1",
        isActive ? "bg-sidebar-row-active" : "hover:bg-sidebar-row-hover",
      )}
    >
      <button
        type="button"
        data-sidebar-row={key}
        data-sidebar-parent={parentKey}
        aria-current={isActive ? "page" : undefined}
        aria-label={[label, statusLabel].filter(Boolean).join(", ")}
        onClick={() => onOpen(threadRef)}
        onContextMenu={(event) => {
          event.preventDefault();
          onContextMenu(
            threadRef,
            { x: event.clientX, y: event.clientY },
            contextMenuSourceOf(event),
          );
        }}
        className="absolute inset-0 cursor-pointer rounded-md outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
      />
      {parentKey === undefined && project ? (
        <ProjectFavicon project={project} className="mt-0.5 size-4 shrink-0" />
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-baseline gap-2">
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-foreground",
              detail !== undefined && "font-medium",
            )}
          >
            {label}
          </span>
          {trailing ??
            (status ? (
              <span className={cn("shrink-0 text-2xs font-medium", status.colorClass)}>
                {statusLabel}
              </span>
            ) : (
              <span className="shrink-0 text-2xs text-sidebar-muted-foreground tabular-nums">
                <RelativeTimeLabel timestamp={resolveThreadActivityTimestamp(thread)} />
              </span>
            ))}
        </span>
        {detail !== undefined ? (
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-xs text-sidebar-muted-foreground">
              {detail}
            </span>
            {accessory}
          </span>
        ) : null}
      </span>
    </li>
  );
}
