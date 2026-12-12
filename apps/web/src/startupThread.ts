import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import * as Schema from "effect/Schema";
import { readLocalStorageValue, writeLocalStorageValue } from "./hooks/useLocalStorage";
import type { AppRouter } from "./router";

export const REOPEN_LAST_THREAD = "desktop-reopen-last-thread";
const LAST_THREAD = "desktop-last-viewed-thread";
const desktop = new WeakMap<AppRouter, "starting" | "running">();

// Leave explicit links and subsequent visits to Home (including deletion redirects) alone.
export function trackDesktopStartup(router: AppRouter) {
  desktop.set(router, "starting");
  const unsubscribe = router.subscribe("onResolved", ({ toLocation }) => {
    if (toLocation.pathname === "/" || toLocation.pathname === "/pair") return;
    desktop.set(router, "running");
    unsubscribe();
  });
}

export function startupSelection(router: AppRouter) {
  if (
    desktop.get(router) !== "starting" ||
    !readLocalStorageValue(REOPEN_LAST_THREAD, true, Schema.Boolean)
  ) {
    return null;
  }
  return readLocalStorageValue(LAST_THREAD, "", Schema.String);
}

export function rememberThread(router: AppRouter, key: string) {
  if (!desktop.has(router)) return;
  writeLocalStorageValue(LAST_THREAD, key, "", Schema.String);
}

type Candidate = Pick<
  EnvironmentThreadShell,
  "environmentId" | "id" | "archivedAt" | "deletedAt"
> & {
  readonly opens?: { readonly openedAt: number } | null | undefined;
};

export function selectStartupThread<T extends Candidate>(
  threads: readonly T[],
  saved: string,
): T | null {
  let latest: T | null = null;
  for (const thread of threads) {
    if (thread.archivedAt != null || thread.deletedAt != null) continue;
    if (saved) {
      if (scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === saved) return thread;
    } else if ((thread.opens?.openedAt ?? 0) > (latest?.opens?.openedAt ?? 0)) {
      // On upgrade there is no device key yet. Only a real open counts, never a background update.
      latest = thread;
    }
  }
  return latest;
}
