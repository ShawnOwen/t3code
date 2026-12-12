import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { T, useGT } from "gt-react";
import { CheckCircle2Icon, CircleIcon, SearchIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { create } from "zustand";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "./ui/input-group";

interface Request {
  readonly folder: string | undefined;
  readonly title: string;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly move: (destination: EnvironmentProject) => Promise<void>;
}

const useRequest = create<{ request: Request | null }>(() => ({ request: null }));

export function openMoveThreadDialog(
  thread: Pick<EnvironmentThreadShell, "environmentId" | "projectId" | "title" | "worktreePath">,
  projects: ReadonlyArray<EnvironmentProject>,
  destinations: ReadonlyArray<EnvironmentProject>,
  move: Request["move"],
) {
  const folder =
    thread.worktreePath ??
    projects.find(
      (project) =>
        project.environmentId === thread.environmentId && project.id === thread.projectId,
    )?.workspaceRoot;
  useRequest.setState({ request: { folder, title: thread.title, projects: destinations, move } });
}

function close() {
  useRequest.setState({ request: null });
}

export function MoveThreadDialogHost() {
  const request = useRequest((state) => state.request);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- release the pending move callback if the host unmounts
  useEffect(() => close, []);
  return request ? <MoveThreadDialog {...request} /> : null;
}

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[\s/\\._·-]+/gu, " ")
    .trim();
}

function matches(projects: Request["projects"], query: string) {
  const phrase = normalize(query);
  if (!phrase) return projects;
  const words = phrase.split(" ");
  return projects
    .flatMap((project) => {
      const title = normalize(project.title);
      const path = normalize(project.workspaceRoot);
      if (!words.every((word) => title.includes(word) || path.includes(word))) return [];
      const rank =
        title === phrase ? 0 : title.startsWith(phrase) ? 1 : title.includes(phrase) ? 2 : 3;
      return [{ project, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ project }) => project);
}

function MoveThreadDialog({ folder, title, projects, move }: Request) {
  const gt = useGT();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(-1);
  const results = matches(projects, query);
  const active = index < 0 && results.length === 1 && normalize(query) ? 0 : index;
  const selected = results[active];
  function select(next: number) {
    setIndex(next);
    document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
  }
  function confirm() {
    if (!selected) return;
    close();
    void move(selected);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup initialFocus={input} className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            <T>Move thread to project</T>
          </DialogTitle>
          <div className="line-clamp-2 wrap-anywhere font-medium text-sm">{title}</div>
          <DialogDescription>
            <T>
              History stays with the thread. Files stay in place. The next turn starts a new
              provider session in the selected project.
            </T>
          </DialogDescription>
          {folder && (
            <div className="text-muted-foreground text-xs">
              <T>Current folder</T>
              <div className="mt-1 max-h-12 overflow-auto wrap-anywhere font-mono">{folder}</div>
            </div>
          )}
          <InputGroup size="lg">
            <InputGroupAddon>
              <SearchIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              ref={input}
              size="lg"
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={selected ? `${listId}-${active}` : undefined}
              aria-label={gt("Search projects")}
              placeholder={gt("Search by project name or folder")}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setIndex(-1);
                document.getElementById(listId)?.scrollTo(0, 0);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  confirm();
                } else if (
                  results.length &&
                  (event.key === "ArrowDown" || event.key === "ArrowUp")
                ) {
                  event.preventDefault();
                  select(
                    event.key === "ArrowDown"
                      ? (active + 1) % results.length
                      : active <= 0
                        ? results.length - 1
                        : active - 1,
                  );
                }
              }}
            />
          </InputGroup>
        </DialogHeader>
        <div
          role="listbox"
          id={listId}
          aria-label={gt("Projects")}
          className="mx-5 mb-3 max-h-[40dvh] min-h-0 space-y-1.5 overflow-y-auto overscroll-contain px-1"
        >
          {results.map((project, i) => {
            const Icon = i === active ? CheckCircle2Icon : CircleIcon;
            return (
              <div
                key={project.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={active === i}
                className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm hover:bg-accent aria-selected:border-primary aria-selected:bg-primary/10"
                onClick={() => {
                  select(i);
                  input.current?.focus({ preventScroll: true });
                }}
              >
                <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 wrap-anywhere">
                  <div className="font-medium">{project.title}</div>
                  <div className="mt-0.5 font-mono text-muted-foreground text-xs">
                    {project.workspaceRoot}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {!results.length && (
          <div role="status" className="px-6 pb-6 text-sm text-muted-foreground">
            <T>No matching projects.</T>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            <T>Cancel</T>
          </Button>
          <Button disabled={!selected} onClick={confirm}>
            <T>Move thread</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
