#!/usr/bin/env python3
"""Keep T3 Code projects current with sessions started in Claude Code and Codex.

The watcher polls the native session stores that Claude Code (CLI and Desktop)
and Codex share with T3 Code, and hands each changed session to the running
T3 Code server through `t3 project import --apply`. The server decides where a
session belongs (worktrees map to their main checkout), links sessions from its
own Claude profile to the native transcript, and appends turns written in other
apps. This script only detects change; it never writes a session store.

Usage:
  session-link-watcher.py            # run until stopped
  session-link-watcher.py --once     # one pass, then exit
  session-link-watcher.py --install  # install and start a per-user LaunchAgent
"""

from __future__ import annotations

import argparse
import json
import os
import plistlib
import sqlite3
import subprocess
import sys
import time
from pathlib import Path

HOME = Path.home()
CLAUDE_PROJECTS = Path(os.environ.get("CLAUDE_CONFIG_DIR") or HOME / ".claude") / "projects"
CODEX_STATE = Path(os.environ.get("CODEX_HOME") or HOME / ".codex") / "state_5.sqlite"
T3 = Path(os.environ.get("T3_CLI") or HOME / ".t3" / "bin" / "t3")
STATE_DIR = Path(os.environ.get("T3_SESSION_LINK_STATE") or HOME / ".t3" / "session-link-watcher")
LABEL = "com.t3code.session-link-watcher"

# Sessions T3 already owns, and SDK/agent sessions Claude Desktop also hides.
SKIP_ENTRYPOINTS = {
    "t3-code", "sdk-cli", "sdk-ts", "sdk-py", "mcp", "bench", "local-agent", "local_agent",
    "claude-code-github-action", "remote", "remote_baku", "remote_cowork", "remote_trigger",
    "remote_desktop", "remote_mobile", "claude_in_slack", "ssh-remote",
}
# Throwaway folders that should never become T3 projects.
SKIP_CWD_PREFIXES = (
    "/private/tmp/", "/tmp/", "/private/var/folders/", str(HOME / ".claude") + "/",
    str(HOME / "Library/Application Support/Claude/scratch-workspaces") + "/",
    str(HOME / ".t3/scratch") + "/",
)
CODEX_INTERACTIVE_SOURCES = {"vscode", "cli"}


def log(event: str, **fields: object) -> None:
    print(json.dumps({"at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "event": event, **fields}), flush=True)


def load_state() -> dict:
    try:
        return json.loads((STATE_DIR / "state.json").read_text())
    except (OSError, ValueError):
        return {}


def save_state(state: dict) -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    tmp = STATE_DIR / "state.json.tmp"
    tmp.write_text(json.dumps(state, indent=1, sort_keys=True))
    tmp.replace(STATE_DIR / "state.json")


def transcript_header(path: Path) -> tuple[str | None, str | None]:
    entrypoint = cwd = None
    try:
        with path.open(errors="ignore") as handle:
            for index, line in enumerate(handle):
                if index > 40 or (entrypoint and cwd):
                    break
                try:
                    record = json.loads(line)
                except ValueError:
                    continue
                entrypoint = entrypoint or record.get("entrypoint")
                cwd = cwd or record.get("cwd")
    except OSError:
        pass
    return entrypoint, cwd


# Errors that stay until the session itself changes. Anything else, such as T3 Code
# not running yet, is retried on the next pass.
PERMANENT_ERRORS = (
    "No interactive Claude Code sessions match",
    "has no readable absolute working directory",
    "A Claude Code project root must be a directory",
    "ENOENT: no such file or directory, realpath",
    "No Codex Desktop project matches",
    "Multiple Codex Desktop projects match",
)
PERMANENT = {"permanent": True}


def import_into_t3(provider: str, selector: str) -> dict | None:
    """Return the import result, PERMANENT when the session can never import as it is, or None to retry."""
    try:
        result = subprocess.run(
            [str(T3), "project", "import", "--from", provider, "--apply", selector],
            capture_output=True, text=True, timeout=600, cwd=str(HOME),
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        log("import-error", provider=provider, selector=selector, error=str(error))
        return None
    if result.returncode != 0:
        error = (result.stderr or result.stdout).strip()[-400:]
        permanent = any(token in error for token in PERMANENT_ERRORS)
        log("import-error", provider=provider, selector=selector, error=error, retry=not permanent)
        return PERMANENT if permanent else None
    try:
        return json.loads(result.stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        log("import-error", provider=provider, selector=selector, error="unreadable result")
        return None


def counts(result: dict) -> dict:
    keys = (
        "importedCount", "linkedCount", "deferredCount", "unchangedCount", "divergedCount", "skippedCount",
    )
    return {key: sum(w.get(key, 0) for w in result.get("workspaces", [])) for key in keys}


MIN_RETRY = 10.0
MAX_RETRY = 600.0


def back_off(retries: dict, key: str, now: float) -> float:
    """Schedule the next attempt for a key, doubling the wait up to MAX_RETRY."""
    delay = min(MAX_RETRY, max(MIN_RETRY, retries.get(key, {}).get("delay", 0) * 2))
    retries[key] = {"at": now + delay, "delay": delay}
    return delay


def claude_pass(state: dict, settle: float) -> int:
    seen = state.setdefault("claude", {})
    retries = state.setdefault("claudeRetry", {})
    changed = 0
    now = time.time()
    for path in CLAUDE_PROJECTS.glob("*/*.jsonl"):
        try:
            stat = path.stat()
        except OSError:
            continue
        stamp = f"{stat.st_mtime_ns}:{stat.st_size}"
        session_id = path.stem
        key = f"{path.parent.name}/{path.name}"  # one session ID can appear under two folders
        if seen.get(key) == stamp or now - stat.st_mtime < settle:
            continue
        if retries.get(key, {}).get("at", 0) > now:
            continue
        entrypoint, cwd = transcript_header(path)
        if entrypoint in SKIP_ENTRYPOINTS or not cwd or cwd.startswith(SKIP_CWD_PREFIXES):
            seen[key] = stamp
            retries.pop(key, None)
            continue
        result = import_into_t3("claude-code", session_id)
        if result is None:
            back_off(retries, key, now)
            continue
        if result is not PERMANENT and counts(result)["deferredCount"] > 0:
            # A T3 Code run is still writing to this session; try again after it.
            log("claude-deferred", session=session_id, retryIn=back_off(retries, key, now))
            continue
        # A session that cannot import is retried only after its transcript changes.
        seen[key] = stamp
        retries.pop(key, None)
        if result is PERMANENT:
            continue
        changed += 1
        log("claude-session", session=session_id, cwd=cwd, entrypoint=entrypoint, **counts(result))
    for key in [key for key in retries if not (CLAUDE_PROJECTS / key).exists()]:
        del retries[key]  # the transcript was removed
    return changed


def codex_desktop_state() -> dict:
    try:
        state = json.loads((CODEX_STATE.parent / ".codex-global-state.json").read_text())
        return state if isinstance(state, dict) else {}
    except (OSError, ValueError):
        return {}


def containing_root(roots: dict, cwd: str) -> str | None:
    """The deepest known project root that contains cwd, like the server's matchingRoot."""
    best = None
    for root in roots:
        if cwd == root or cwd.startswith(root.rstrip("/") + "/"):
            if best is None or len(root) > len(best):
                best = root
    return best


def resolve_codex_project(row: tuple, roots: dict, desktop: dict) -> str | None:
    """Pick the Codex Desktop project for a thread in the order the T3 Code server uses."""
    thread_id, cwd, project_id = row
    if project_id:
        return project_id
    assignment = (desktop.get("thread-project-assignments") or {}).get(thread_id) or {}
    host = (desktop.get("thread-project-membership-host-ids") or {}).get(thread_id)
    if isinstance(assignment, dict) and isinstance(assignment.get("projectId"), str):
        return assignment["projectId"] if host in (None, "local", "durable") else None
    if thread_id in set(desktop.get("projectless-thread-ids") or []):
        return None
    root = containing_root(roots, cwd) if isinstance(cwd, str) else None
    if root is not None:
        return roots[root]
    hinted = set()
    for key, hints in desktop.items():
        if key == "thread-workspace-root-hints" or key.startswith(
            "electron-owner-value:thread-workspace-root-hints:"
        ):
            value = hints.get(thread_id) if isinstance(hints, dict) else None
            hint_root = containing_root(roots, value) if isinstance(value, str) else None
            if hint_root is not None:
                hinted.add(roots[hint_root])
    return hinted.pop() if len(hinted) == 1 else None


def codex_pass(state: dict, settle: float) -> int:
    if not CODEX_STATE.exists():
        return 0
    codex = state.setdefault("codex", {"since": 0})
    pending = codex.setdefault("pending", {})
    now = time.time()
    cutoff_ms = int((now - settle) * 1000)
    try:
        db = sqlite3.connect(f"file:{CODEX_STATE}?mode=ro", uri=True, timeout=5)
        columns = {row[1] for row in db.execute("PRAGMA table_info(threads)")}
        project_column = "project_id" if "project_id" in columns else "NULL"
        rows = db.execute(
            f"""
            SELECT id, cwd, {project_column}
            FROM threads
            WHERE updated_at_ms > ? AND updated_at_ms <= ? AND archived = 0
              AND COALESCE(originator, '') != 'T3 Code' AND source IN (%s)
            """ % ",".join("?" * len(CODEX_INTERACTIVE_SOURCES)),
            (codex["since"], cutoff_ms, *sorted(CODEX_INTERACTIVE_SOURCES)),
        ).fetchall()
        roots = {path: project for project, path in db.execute("SELECT project_id, path FROM project_roots")}
        db.close()
    except sqlite3.Error as error:
        log("codex-read-error", error=str(error))
        return 0
    desktop = codex_desktop_state() if rows else {}
    for project in (desktop.get("local-projects") or {}).values():
        if isinstance(project, dict) and isinstance(project.get("id"), str):
            for path in project.get("rootPaths") or []:
                roots.setdefault(path, project["id"])
    # Every changed project is queued, so the cursor can move past it; a failing
    # project waits in the queue without holding back the others.
    for row in rows:
        project_id = resolve_codex_project(row, roots, desktop)
        if project_id is not None:
            pending.setdefault(project_id, {"at": 0, "delay": 0})
    codex["since"] = max(codex["since"], cutoff_ms)
    changed = 0
    for project_id, entry in list(pending.items()):
        if entry["at"] > now:
            continue
        result = import_into_t3("codex-desktop", project_id)
        if result is None:
            back_off(pending, project_id, now)
            continue
        del pending[project_id]
        if result is PERMANENT:
            continue
        changed += 1
        log("codex-project", project=project_id, **counts(result))
    return changed


def run(once: bool, interval: float, settle: float) -> None:
    state = load_state()
    first = "claude" not in state
    if first:
        # Start from now: earlier sessions are covered by a one-time project import.
        state["claude"] = {}
        for path in CLAUDE_PROJECTS.glob("*/*.jsonl"):
            try:
                stat = path.stat()
            except OSError:
                continue
            state["claude"][f"{path.parent.name}/{path.name}"] = f"{stat.st_mtime_ns}:{stat.st_size}"
        state["codex"] = {"since": int(time.time() * 1000)}
        save_state(state)
        log("baseline", claudeSessions=len(state["claude"]))
    while True:
        claude_pass(state, settle)
        codex_pass(state, settle)
        state["lastPassAt"] = time.time()
        save_state(state)
        if once:
            return
        time.sleep(interval)


def install(interval: float, settle: float) -> None:
    agents = HOME / "Library" / "LaunchAgents"
    agents.mkdir(parents=True, exist_ok=True)
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    plist = agents / f"{LABEL}.plist"
    plist.write_bytes(plistlib.dumps({
        "Label": LABEL,
        "ProgramArguments": ["/usr/bin/python3", str(Path(__file__).resolve()),
                             "--interval", str(interval), "--settle", str(settle)],
        "RunAtLoad": True,
        "KeepAlive": True,
        "ProcessType": "Background",
        "LowPriorityIO": True,
        "StandardOutPath": str(STATE_DIR / "watcher.log"),
        "StandardErrorPath": str(STATE_DIR / "watcher.err.log"),
    }))
    domain = f"gui/{os.getuid()}"
    subprocess.run(["launchctl", "bootout", domain, str(plist)], capture_output=True)
    subprocess.run(["launchctl", "bootstrap", domain, str(plist)], check=True)
    print(plist)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--interval", type=float, default=10.0, help="seconds between passes")
    parser.add_argument("--settle", type=float, default=15.0,
                        help="seconds a session must be quiet before import, so a turn in progress is not read")
    args = parser.parse_args()
    if not T3.exists():
        sys.exit(f"T3 Code CLI not found at {T3}")
    if args.install:
        install(args.interval, args.settle)
    else:
        run(args.once, args.interval, args.settle)


if __name__ == "__main__":
    main()
