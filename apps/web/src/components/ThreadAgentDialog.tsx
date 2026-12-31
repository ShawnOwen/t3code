import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  DEFAULT_SERVER_SETTINGS,
  type EnvironmentId,
  type ProjectId,
  type ScopedThreadRef,
  THREAD_AGENT_INSTRUCTIONS_MAX_LENGTH,
  THREAD_AGENT_TYPES,
  ThreadAgentId,
  type ThreadAgentMain,
  type ThreadAgentType,
  isThreadAgentType,
  threadAgentTypeOf,
  threadAgentIdFromName,
  threadAgentRepos,
  threadAgentTitle,
} from "@t3tools/contracts";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { useRouter } from "@tanstack/react-router";
import { msg, T, useGT } from "gt-react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { create } from "zustand";

import { m } from "../i18n/messages";
import { newThreadId, randomUUID } from "../lib/utils";
import { providerInstanceEntriesFor } from "../providerInstances";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { useAgentMainThreads, useProjects, useQuietThreadProjection } from "../state/entities";
import { environmentServerConfigsAtom } from "../state/server";
import { threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { agentNameFromTitle } from "../threadAgents";
import { buildThreadRouteParams } from "../threadRoutes";
import {
  resolveThreadAgentDialogProfile,
  type ThreadAgentDialogProfile,
} from "./ThreadAgentDialog.logic";
import { scheduledTaskDefaultModel } from "./settings/scheduledTasksSettings.logic";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "./ui/select";
import { Textarea } from "./ui/textarea";

interface Request {
  readonly environmentId: EnvironmentId;
  /** The thread that is, or becomes, the agent's main thread. Null starts a new one. */
  readonly thread: Pick<EnvironmentThreadShell, "id" | "projectId" | "title"> | null;
  /** The main thread of an existing agent, whose profile the form edits. */
  readonly profileFrom: ScopedThreadRef | null;
}

const useRequest = create<{ request: Request | null }>(() => ({ request: null }));

export function openThreadAgentDialog(request: Request) {
  useRequest.setState({ request });
}

function close() {
  useRequest.setState({ request: null });
}

export function ThreadAgentDialogHost() {
  const request = useRequest((state) => state.request);
  return request ? <ThreadAgentDialog {...request} /> : null;
}

function ThreadAgentDialog(request: Request) {
  const { profileFrom } = request;
  // Thread lists leave the instructions out, so an existing profile comes from its thread.
  const detail = useQuietThreadProjection(profileFrom);
  const profileState = resolveThreadAgentDialogProfile({
    profileRequested: profileFrom !== null,
    detailLoaded: detail !== null,
    agent: detail?.projection.thread.agent,
  });
  const profile = profileState.status === "ready" ? profileState.profile : null;
  const editing = profileFrom !== null && profileFrom.threadId === request.thread?.id;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {editing ? (
              <T>Agent settings</T>
            ) : profileFrom !== null ? (
              <T>Move agent to this thread</T>
            ) : (
              <T>Set up an agent</T>
            )}
          </DialogTitle>
          <DialogDescription>
            {profileFrom !== null && !editing ? (
              <T>
                This thread becomes the agent's main thread. The current main thread stays with the
                agent as an ordinary thread.
              </T>
            ) : (
              <T>
                An agent is one main thread that stays open as the address for its work. It cannot
                be settled, archived or deleted while it is an agent.
              </T>
            )}
          </DialogDescription>
        </DialogHeader>
        {profileState.status === "loading" ? (
          <DialogPanel>
            <p role="status" className="text-sm text-muted-foreground">
              <T>Loading agent…</T>
            </p>
          </DialogPanel>
        ) : profileState.status === "missing" ? (
          <>
            <DialogPanel>
              <p role="status" className="text-sm text-muted-foreground">
                <T>This thread is not an agent's main thread.</T>
              </p>
            </DialogPanel>
            <DialogFooter>
              <Button variant="outline" onClick={close}>
                <T>Close</T>
              </Button>
            </DialogFooter>
          </>
        ) : (
          <ThreadAgentForm {...request} profile={profile} editing={editing} />
        )}
      </DialogPopup>
    </Dialog>
  );
}

interface RouteDraft {
  readonly key: string;
  readonly when: string;
  readonly agentId: ThreadAgentId | null;
}

function ThreadAgentForm({
  environmentId,
  thread,
  profile,
  editing,
}: Request & { readonly profile: ThreadAgentDialogProfile | null; readonly editing: boolean }) {
  const gt = useGT();
  const formId = useId();
  const router = useRouter();
  // A linked project stays listed once archived, so it can be taken off the agent.
  const projects = useProjects().filter(
    (project) =>
      project.environmentId === environmentId &&
      !project.isScratch &&
      (project.archivedAt == null || profile?.projectIds.includes(project.id) === true),
  );
  const otherAgents = useAgentMainThreads().filter(
    (main) => main.environmentId === environmentId && main.agent.id !== profile?.id,
  );
  const createThread = useOrchestrationCommand(threadEnvironment.create, { reportFailure: false });
  const deleteThread = useOrchestrationCommand(threadEnvironment.delete, { reportFailure: false });
  const setAgent = useOrchestrationCommand(threadEnvironment.setAgent, { reportFailure: false });

  const [name, setName] = useState(
    () => profile?.name ?? agentNameFromTitle(thread?.title ?? "") ?? "",
  );
  const [type, setType] = useState<ThreadAgentType | "">(threadAgentTypeOf(profile ?? {}) ?? "");
  const [reposText, setReposText] = useState(() =>
    threadAgentRepos(profile ?? { repos: [] }).join("\n"),
  );
  const [purpose, setPurpose] = useState(profile?.purpose ?? "");
  const [instructions, setInstructions] = useState(profile?.instructions ?? "");
  const [accepts, setAccepts] = useState(profile?.accepts ?? "");
  const [returns, setReturns] = useState(profile?.returns ?? "");
  const [homeProjectId, setHomeProjectId] = useState<ProjectId | null>(thread?.projectId ?? null);
  const [projectIds, setProjectIds] = useState<ReadonlyArray<ProjectId>>(
    // The server refuses deleted projects, which have no row to untick.
    projects
      .filter(
        (project) => profile?.projectIds.includes(project.id) ?? project.id === thread?.projectId,
      )
      .map((project) => project.id),
  );
  const [routes, setRoutes] = useState<ReadonlyArray<RouteDraft>>(
    (profile?.routes ?? []).map((route) => ({ ...route, key: randomUUID() })),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const text = {
    name: name.trim(),
    purpose: purpose.trim(),
    instructions: instructions.trim(),
    accepts: accepts.trim(),
    returns: returns.trim(),
  };
  const repos = reposText
    .split(/[\n,]/)
    .map((value) => value.trim())
    .filter((value) => value !== "");
  const complete =
    Object.values(text).every((value) => value !== "") &&
    type !== "" &&
    homeProjectId !== null &&
    routes.every((route) => route.when.trim() !== "" && route.agentId !== null);

  const startThread = async (projectId: ProjectId, title: string) => {
    const project = projects.find((candidate) => candidate.id === projectId);
    const config = appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId);
    const settings = config?.settings ?? DEFAULT_SERVER_SETTINGS;
    const modelSelection = scheduledTaskDefaultModel(
      settings,
      project ?? null,
      providerInstanceEntriesFor(config?.providers ?? [], settings, projectId),
    );
    if (modelSelection === null) {
      throw new Error(m(msg("No model is available. Set up a provider first.")));
    }
    const threadId = newThreadId();
    const created = await createThread({
      environmentId,
      input: {
        threadId,
        projectId,
        title,
        modelSelection,
        runtimeMode: resolveProjectSettings(settings, projectId, project).settings
          .defaultRuntimeMode,
        interactionMode: "default",
        branch: null,
        worktreePath: null,
      },
    });
    if (created._tag === "Failure") throw squashAtomCommandFailure(created);
    return threadId;
  };

  const save = async () => {
    if (homeProjectId === null) return;
    if (type === "") return;
    const agent: ThreadAgentMain = {
      kind: "main",
      // Fixed once created. A name without Latin letters or digits gets a made-up ID.
      id:
        profile?.id ??
        ThreadAgentId.make(threadAgentIdFromName(text.name) || `agent-${randomUUID().slice(0, 8)}`),
      ...text,
      type,
      projectIds,
      repos,
      routes: routes.flatMap((route) =>
        route.agentId === null ? [] : [{ when: route.when.trim(), agentId: route.agentId }],
      ),
    };
    const threadId = thread?.id ?? (await startThread(homeProjectId, threadAgentTitle(agent)));
    const result = await setAgent({
      environmentId,
      input: { threadId, agent, ...(profile !== null && !editing ? { takeOver: true } : {}) },
    });
    if (result._tag === "Failure") {
      // A thread started for an agent that was refused has no purpose.
      if (thread === null) {
        await deleteThread({ environmentId, input: { threadId, onlyIfUnused: true } });
      }
      throw squashAtomCommandFailure(result);
    }
    close();
    if (thread === null) {
      await router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
      });
    }
  };

  return (
    <>
      <DialogPanel>
        <form
          id={formId}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!complete || saving) return;
            setSaving(true);
            setError(null);
            void save()
              .catch((cause: unknown) =>
                setError(thrownErrorMessage(cause, m) ?? gt("An error occurred.")),
              )
              .finally(() => setSaving(false));
          }}
        >
          {thread === null ? (
            <Field label={gt("Project")} htmlFor={`${formId}-home`}>
              <Select
                value={homeProjectId}
                onValueChange={(value) => {
                  const projectId = value as ProjectId;
                  setHomeProjectId(projectId);
                  setProjectIds((current) =>
                    current.includes(projectId) ? current : [...current, projectId],
                  );
                }}
              >
                <SelectTrigger id={`${formId}-home`} size="sm">
                  <SelectValue placeholder={gt("Select a project")}>
                    {projects.find((project) => project.id === homeProjectId)?.title}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {projects.map((project) => (
                    <SelectItem key={project.id} value={project.id} label={project.title}>
                      {project.title}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </Field>
          ) : null}
          <Field label={gt("Name")} htmlFor={`${formId}-name`}>
            <Input
              id={`${formId}-name`}
              autoFocus
              required
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field
            label={gt("Type", { $context: "field label: durable agent type" })}
            hint={gt("Each durable agent is exactly one type")}
            htmlFor={`${formId}-type`}
          >
            <Select
              value={type === "" ? null : type}
              onValueChange={(value) => {
                if (typeof value === "string" && isThreadAgentType(value)) setType(value);
              }}
            >
              <SelectTrigger id={`${formId}-type`} size="sm">
                <SelectValue placeholder={gt("Select a type")}>
                  {type === "" ? null : threadAgentTypeLabel(type, gt)}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {THREAD_AGENT_TYPES.map((value) => {
                  const label = threadAgentTypeLabel(value, gt);
                  return (
                    <SelectItem key={value} value={value} label={label}>
                      {label}
                    </SelectItem>
                  );
                })}
              </SelectPopup>
            </Select>
          </Field>
          {profile !== null ? (
            <Field label={gt("Routing ID")} htmlFor={`${formId}-id`}>
              <Input id={`${formId}-id`} readOnly value={profile.id} />
            </Field>
          ) : null}
          <Field
            label={gt("Purpose")}
            hint={gt("What this agent is responsible for")}
            htmlFor={`${formId}-purpose`}
          >
            <Textarea
              id={`${formId}-purpose`}
              aria-describedby={`${formId}-purpose-hint`}
              required
              rows={2}
              maxLength={500}
              value={purpose}
              onChange={(event) => setPurpose(event.target.value)}
            />
          </Field>
          <Field
            label={gt("Instructions")}
            hint={gt("Sent to the model in every thread of this agent")}
            htmlFor={`${formId}-instructions`}
          >
            <Textarea
              id={`${formId}-instructions`}
              aria-describedby={`${formId}-instructions-hint`}
              required
              rows={6}
              maxLength={THREAD_AGENT_INSTRUCTIONS_MAX_LENGTH}
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={gt("Accepts", { $context: "field label: work an agent accepts" })}
              hint={gt("Work others can send it")}
              htmlFor={`${formId}-accepts`}
            >
              <Textarea
                id={`${formId}-accepts`}
                aria-describedby={`${formId}-accepts-hint`}
                required
                rows={3}
                maxLength={1000}
                value={accepts}
                onChange={(event) => setAccepts(event.target.value)}
              />
            </Field>
            <Field
              label={gt("Returns", { $context: "field label: results an agent sends back" })}
              hint={gt("What the sender gets back")}
              htmlFor={`${formId}-returns`}
            >
              <Textarea
                id={`${formId}-returns`}
                aria-describedby={`${formId}-returns-hint`}
                required
                rows={3}
                maxLength={1000}
                value={returns}
                onChange={(event) => setReturns(event.target.value)}
              />
            </Field>
          </div>
          <LinkedProjects projects={projects} selected={projectIds} onChange={setProjectIds} />
          <Field
            label={gt("Repos")}
            hint={gt("Optional repository locators, one per line")}
            htmlFor={`${formId}-repos`}
          >
            <Textarea
              id={`${formId}-repos`}
              aria-describedby={`${formId}-repos-hint`}
              rows={2}
              value={reposText}
              onChange={(event) => setReposText(event.target.value)}
            />
          </Field>
          <fieldset className="min-w-0 space-y-2">
            <legend className="text-sm font-medium">
              <T>Routes to other agents</T>
            </legend>
            {routes.map((route, index) => {
              const change = (next: Partial<RouteDraft>) =>
                setRoutes((current) =>
                  current.map((item) => (item.key === route.key ? { ...item, ...next } : item)),
                );
              return (
                <div key={route.key} className="flex items-start gap-2">
                  <Input
                    aria-label={gt("Work to route {number}", { number: index + 1 })}
                    placeholder={gt("When the work is…")}
                    maxLength={300}
                    value={route.when}
                    onChange={(event) => change({ when: event.target.value })}
                  />
                  <Select
                    value={route.agentId}
                    onValueChange={(value) => change({ agentId: value as ThreadAgentId })}
                  >
                    <SelectTrigger
                      aria-label={gt("Agent for route {number}", { number: index + 1 })}
                      className="w-48 shrink-0"
                    >
                      <SelectValue placeholder={gt("Select an agent")}>
                        {otherAgents.find((main) => main.agent.id === route.agentId)?.agent.name ??
                          route.agentId}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      {otherAgents.map((main) => (
                        <SelectItem
                          key={main.agent.id}
                          value={main.agent.id}
                          label={main.agent.name}
                        >
                          {main.agent.name}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={gt("Remove route {number}", { number: index + 1 })}
                    onClick={() =>
                      setRoutes((current) => current.filter((item) => item.key !== route.key))
                    }
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              );
            })}
            {otherAgents.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                <T>There are no other agents to route work to yet.</T>
              </p>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setRoutes((current) => [
                    ...current,
                    { key: randomUUID(), when: "", agentId: null },
                  ])
                }
              >
                <PlusIcon />
                <T>Add route</T>
              </Button>
            )}
          </fieldset>
        </form>
      </DialogPanel>
      <DialogFooter>
        {error ? (
          <p role="alert" className="me-auto text-sm text-destructive">
            {error}
          </p>
        ) : complete ? null : (
          <p className="me-auto text-xs text-muted-foreground">
            <T>Fill in every field to continue.</T>
          </p>
        )}
        <Button variant="outline" onClick={close}>
          <T>Cancel</T>
        </Button>
        <Button type="submit" form={formId} disabled={!complete || saving}>
          {editing ? <T>Save agent</T> : profile !== null ? <T>Move agent</T> : <T>Create agent</T>}
        </Button>
      </DialogFooter>
    </>
  );
}

function threadAgentTypeLabel(type: ThreadAgentType, gt: (message: string) => string): string {
  switch (type) {
    case "router":
      return gt("Router");
    case "orchestrator":
      return gt("Orchestrator");
    case "builder":
      return gt("Builder");
    case "tester":
      return gt("Tester");
    case "merger":
      return gt("Merger");
  }
}

function LinkedProjects({
  projects,
  selected,
  onChange,
}: {
  projects: ReadonlyArray<EnvironmentProject>;
  selected: ReadonlyArray<ProjectId>;
  onChange: (next: ReadonlyArray<ProjectId>) => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  // Chosen ones first, as of opening, so a row does not move when it is checked.
  const [order] = useState(() => new Set(selected));
  const phrase = query.trim().toLowerCase();
  const listed = projects
    .filter(
      (project) =>
        project.title.toLowerCase().includes(phrase) ||
        project.workspaceRoot.toLowerCase().includes(phrase),
    )
    .sort((left, right) => Number(order.has(right.id)) - Number(order.has(left.id)));
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">
        {gt("Linked projects ({count})", { count: selected.length })}
      </legend>
      <Input
        type="search"
        size="sm"
        aria-label={gt("Search projects")}
        placeholder={gt("Search by project name or folder")}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border p-2">
        {listed.map((project) => (
          <label key={project.id} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={selected.includes(project.id)}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? [...selected, project.id]
                    : selected.filter((projectId) => projectId !== project.id),
                )
              }
            />
            <span className="min-w-0 truncate">{project.title}</span>
            <span className="min-w-0 flex-1 truncate text-end font-mono text-2xs text-muted-foreground">
              {project.workspaceRoot}
            </span>
          </label>
        ))}
        {listed.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            <T>No matching projects.</T>
          </p>
        ) : null}
      </div>
    </fieldset>
  );
}

function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={htmlFor}>{label}</Label>
        {hint ? (
          <span id={`${htmlFor}-hint`} className="text-2xs text-muted-foreground">
            {hint}
          </span>
        ) : null}
      </div>
      {children}
    </div>
  );
}
