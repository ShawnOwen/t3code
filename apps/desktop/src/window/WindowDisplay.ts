import type { DesktopWindowDisplay } from "@t3tools/contracts";
import * as Electron from "electron";

type DisplayIdentity = Pick<Electron.Display, "id" | "label">;

export function identifyWindowDisplay(
  display: DisplayIdentity,
  connectedDisplays: readonly DisplayIdentity[],
): DesktopWindowDisplay | null {
  if (display.id < 0) return null;

  const label = display.label.trim();
  // The OS can reassign display IDs on restart. Use an unambiguous label when available.
  const uniqueLabel =
    label !== "" &&
    !connectedDisplays.some((other) => other.id !== display.id && other.label.trim() === label);
  return {
    key: uniqueLabel ? `label:${label}` : `id:${display.id}`,
    label: label || String(display.id),
  };
}

export function readWindowDisplay(window: Electron.BrowserWindow): DesktopWindowDisplay | null {
  if (window.isDestroyed()) return null;
  try {
    const screen = Electron.screen;
    return identifyWindowDisplay(
      screen.getDisplayMatching(window.getBounds()),
      screen.getAllDisplays(),
    );
  } catch {
    return null;
  }
}
