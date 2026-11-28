// @effect-diagnostics-next-line nodeBuiltinImport:off -- Electron session storage uses native paths.
import * as NodeFS from "node:fs";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Electron session storage uses native paths.
import * as NodePath from "node:path";
import { app, BrowserWindow, dialog, Menu, type Session, type WebContents } from "electron";
import Store from "electron-store";
import { lastPassMenuItem } from "./LastPassFill.ts";

const pickerPreferences = () =>
  new Store<{ lastDirectory: string }>({ name: "preview-extension-picker" });

function preferences(session: Session) {
  const storagePath = session.storagePath;
  if (!storagePath) return undefined;
  return new Store<{ paths: string[] }>({ cwd: storagePath, name: "preview-extensions" });
}

export async function restorePreviewExtensions(session: Session) {
  if (!session.extensions) return;
  try {
    for (const path of preferences(session)?.get("paths", []) ?? []) {
      try {
        await session.extensions.loadExtension(path);
      } catch (error) {
        // @effect-diagnostics-next-line globalConsole:off -- This native Electron callback has no Effect runtime.
        console.warn("Could not restore a preview extension", error);
      }
    }
  } catch (error) {
    // @effect-diagnostics-next-line globalConsole:off -- This native Electron callback has no Effect runtime.
    console.warn("Could not read preview extensions", error);
  }
}

function popupUrl(extension: Electron.Extension) {
  const manifest = extension.manifest;
  const popup = manifest.action?.default_popup ?? manifest.browser_action?.default_popup;
  if (typeof popup !== "string" || !popup) return undefined;
  const base = new URL(extension.url);
  let url: URL;
  try {
    url = new URL(popup, base);
  } catch {
    return undefined;
  }
  if (url.protocol === base.protocol && url.host === base.host && !url.username && !url.password) {
    return url.href;
  }
}

export function showPreviewExtensions(wc: WebContents, parent: BrowserWindow, platform: string) {
  const session = wc.session;
  const saved = preferences(session);
  if (!saved) {
    void dialog.showMessageBox(parent, {
      message: "Extensions are available in saved browser profiles.",
    });
    return;
  }

  const report = (error: unknown) =>
    dialog.showErrorBox(
      "Browser extensions",
      error instanceof Error ? error.message : String(error),
    );
  const loaded = session.extensions.getAllExtensions();
  const paths = saved.get("paths", []);
  const comet = NodePath.join(app.getPath("home"), "Library", "Application Support", "Comet");
  const lastDirectory = pickerPreferences().get("lastDirectory");
  const defaultPath =
    lastDirectory && NodeFS.existsSync(lastDirectory)
      ? lastDirectory
      : platform === "darwin" && NodeFS.existsSync(comet)
        ? comet
        : undefined;

  Menu.buildFromTemplate([
    lastPassMenuItem(wc, parent),
    { type: "separator" },
    {
      label: "Load extension folder…",
      click: () => {
        void (async () => {
          const result = await dialog.showOpenDialog(parent, {
            title: "Select the extension version folder containing manifest.json",
            properties: ["openDirectory"],
            ...(defaultPath ? { defaultPath } : {}),
          });
          const path = result.filePaths[0];
          if (result.canceled || !path) return;
          const current = saved.get("paths", []);
          if (
            current.includes(path) &&
            session.extensions.getAllExtensions().some((item) => item.path === path)
          )
            return;
          await session.extensions.loadExtension(path);
          saved.set("paths", [...new Set([...saved.get("paths", []), path])]);
          pickerPreferences().set("lastDirectory", path);
        })().catch(report);
      },
    },
    ...loaded.map((extension): Electron.MenuItemConstructorOptions => ({
      label: extension.name,
      submenu: [
        {
          label: "Open popup",
          enabled: Boolean(popupUrl(extension)),
          click: () => {
            const url = popupUrl(extension);
            if (!url || parent.isDestroyed()) return;
            const popup = new BrowserWindow({
              parent,
              width: 440,
              height: 620,
              title: extension.name,
              autoHideMenuBar: true,
              webPreferences: {
                session,
                sandbox: true,
                contextIsolation: true,
                nodeIntegration: false,
              },
            });
            popup.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
            popup.webContents.on("will-frame-navigate", (event) => {
              const target = new URL(event.url);
              const source = new URL(url);
              if (target.protocol !== source.protocol || target.host !== source.host)
                event.preventDefault();
            });
            popup.webContents.on("will-redirect", (event) => event.preventDefault());
            void popup.loadURL(url).catch((error) => {
              if (!popup.isDestroyed()) popup.close();
              report(error);
            });
          },
        },
        {
          label: "Remove from this profile",
          click: () => {
            try {
              saved.set(
                "paths",
                saved.get("paths", []).filter((path) => path !== extension.path),
              );
              session.extensions.removeExtension(extension.id);
            } catch (error) {
              report(error);
            }
          },
        },
      ],
    })),
    ...paths
      .filter((path) => !loaded.some((extension) => extension.path === path))
      .map((path): Electron.MenuItemConstructorOptions => ({
        label: `Forget unavailable extension (${path})`,
        click: () => {
          try {
            saved.set(
              "paths",
              saved.get("paths", []).filter((entry) => entry !== path),
            );
          } catch (error) {
            report(error);
          }
        },
      })),
  ]).popup({ window: parent });
}
