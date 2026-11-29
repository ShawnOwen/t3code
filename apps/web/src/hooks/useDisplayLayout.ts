import type { DesktopWindowDisplay } from "@t3tools/contracts";
import type { DisplayLayoutMode } from "@t3tools/contracts/settings";
import { useEffect, useState } from "react";

import { persistClientSettingsUpdate, useClientSettings } from "./useSettings";

export const DISPLAY_LAYOUT_PERCENT = { files: 62, browser: 65 } as const;

export function useDisplayLayout() {
  const [display, setDisplay] = useState<DesktopWindowDisplay | null>(null);
  const mode = useClientSettings((settings) =>
    display ? (settings.displayLayouts[display.key] ?? null) : null,
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the native window's display, including moves between monitors
  useEffect(() => {
    const bridge = window.desktopBridge;
    if (!bridge?.getWindowDisplay) return;
    let useInitial = true;
    const unsubscribe = bridge.onWindowDisplayChange?.((next) => {
      useInitial = false;
      setDisplay(next);
    });
    void bridge.getWindowDisplay().then(
      (current) => {
        if (useInitial) setDisplay(current);
      },
      () => undefined,
    );
    return () => {
      useInitial = false;
      unsubscribe?.();
    };
  }, []);

  return {
    display,
    mode,
    setMode(mode: DisplayLayoutMode | null) {
      if (!display) return;
      return persistClientSettingsUpdate((current) => {
        const next = { ...current.displayLayouts };
        if (mode === null) delete next[display.key];
        else next[display.key] = mode;
        return { ...current, displayLayouts: next };
      });
    },
  };
}
