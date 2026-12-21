// @effect-diagnostics-next-line nodeBuiltinImport:off -- The native menu invokes the local CLI directly.
import * as NodeChildProcess from "node:child_process";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Locate the installed CLI without a shell.
import * as NodeFS from "node:fs";
import { dialog, type BrowserWindow, type WebContents } from "electron";

const cliLocations = ["/opt/homebrew/bin/lpass", "/usr/local/bin/lpass", "/usr/bin/lpass"];

// The browser extension and this CLI keep separate sessions. A signed-in extension does not sign in the CLI.
const signedOutMessage =
  "LastPass CLI on this Mac is signed out. This menu uses the CLI, not the browser extension, " +
  "which keeps its own sign-in. Sign in to the CLI in Terminal (lpass login --trust YOUR_EMAIL), then try again.";

type CliFailure = "signed_out" | "timeout" | "failed";

const failureMessages: Record<CliFailure, string> = {
  signed_out: signedOutMessage,
  timeout: "LastPass CLI did not answer in time. Try again.",
  failed: "LastPass CLI could not read the vault.",
};

function cliError(kind: CliFailure): Error & { readonly kind: CliFailure } {
  return Object.assign(new Error(failureMessages[kind]), { kind });
}

function failureOf(error: unknown): CliFailure | undefined {
  const kind = (error as { kind?: unknown } | null)?.kind;
  return kind === "signed_out" || kind === "timeout" || kind === "failed" ? kind : undefined;
}

function runLastPass(executable: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    NodeChildProcess.execFile(
      executable,
      args,
      { timeout: 15000, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        // Never pass the CLI's own output on: it can name the account or an entry.
        if (!error) resolve(stdout);
        else reject(cliError(error.killed ? "timeout" : "failed"));
      },
    );
  });
}

/** `lpass status --quiet` exits 0 only while the CLI agent holds the vault key. It prints and starts nothing. */
async function requireSignedIn(executable: string): Promise<void> {
  try {
    await runLastPass(executable, ["status", "--quiet"]);
  } catch (error) {
    if (failureOf(error) === "timeout") throw error;
    throw cliError("signed_out");
  }
}

// `auto` refreshes the local copy when it is old, so a password changed in the vault is not filled from a stale copy.
const sync = "--sync=auto";

export function lastPassMenuItem(
  wc: WebContents,
  parent: BrowserWindow,
): Electron.MenuItemConstructorOptions {
  const executable = cliLocations.find((path) => NodeFS.existsSync(path));
  const page = URL.parse(wc.getURL());
  return {
    label: "Fill from LastPass…",
    enabled: Boolean(executable && page?.protocol === "https:"),
    click: () => {
      if (
        !executable ||
        page?.protocol !== "https:" ||
        wc.isDestroyed() ||
        wc.getURL() !== page.href
      )
        return;
      const frame = wc.mainFrame;
      void (async () => {
        await requireSignedIn(executable);
        const listing = await runLastPass(executable, [
          "ls",
          sync,
          "--format",
          "%ai\t%au\t%al\t%an",
        ]);
        const matches = listing.split("\n").flatMap((line) => {
          const [id, username, url, name, extra] = line.split("\t");
          if (!id || !/^\d+$/.test(id) || !username || !url || extra !== undefined) return [];
          return URL.parse(url)?.origin === page.origin ? [{ id, username, name }] : [];
        });
        if (matches.length === 0)
          throw new Error("No cached LastPass entry matches this exact HTTPS origin.");
        const selection = await dialog.showMessageBox(parent, {
          message: `Fill a saved password on ${page.hostname}?`,
          buttons: [
            "Cancel",
            ...matches.map(
              ({ username, name }, index) => `${index + 1}. ${username}${name ? ` (${name})` : ""}`,
            ),
          ],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });
        const chosen = matches[selection.response - 1];
        if (!chosen || wc.isDestroyed() || wc.mainFrame !== frame || wc.getURL() !== page.href)
          return;

        const password = (
          await runLastPass(executable, ["show", sync, "--password", chosen.id])
        ).replace(/\n$/, "");
        if (!password || wc.isDestroyed() || wc.mainFrame !== frame || wc.getURL() !== page.href)
          return;

        // Evaluate only in the selected main frame. Recheck the exact URL in the renderer
        // to cover navigation after the main-process check. The expression returns a boolean.
        const filled = await wc
          .executeJavaScriptInIsolatedWorld(1001, [
            {
              code: `(() => {
            if (location.href !== ${JSON.stringify(page.href)}) return false;
            const fields = [...document.querySelectorAll('input[type="password"]')].filter(
              (field) => !field.disabled && !field.readOnly && field.getClientRects().length > 0 &&
                getComputedStyle(field).visibility === 'visible'
            );
            if (fields.length !== 1 || fields[0].autocomplete === 'new-password') return false;
            const field = fields[0];
            const form = field.form;
            const user = form?.querySelector('input[autocomplete="username"],input[type="email"]');
            if (user?.value && user.value.toLowerCase() !== ${JSON.stringify(chosen.username.toLowerCase())}) return false;
            const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            field.focus();
            if (!field.isConnected || location.href !== ${JSON.stringify(page.href)}) return false;
            setValue.call(field, ${JSON.stringify(password)});
            field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
            field.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
          })()`,
            },
          ])
          .catch(() => false);
        if (!filled)
          throw new Error(
            "LastPass needs one visible sign-in password field on the selected page.",
          );
      })().catch((error: unknown) => {
        if (!parent.isDestroyed()) {
          dialog.showErrorBox(
            "LastPass",
            error instanceof Error ? error.message : "LastPass could not fill the password.",
          );
        }
      });
    },
  };
}
