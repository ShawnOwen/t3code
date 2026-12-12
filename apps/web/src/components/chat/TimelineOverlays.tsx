import { T } from "gt-react";
import { ChevronDownIcon, PaperclipIcon } from "lucide-react";

import { useLayoutEffect } from "react";
import { hasMacChatShortcuts, scrollToEndShortcut } from "../../chatShortcuts";
import { useStableCallback } from "../../hooks/useStableCallback";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { installScrollToEndShortcut } from "./scrollToEndShortcut";
import { Button } from "../ui/button";

export function WorkspaceFileDropOverlay() {
  return (
    <div
      className="pointer-events-none absolute inset-2 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary/60 bg-primary/[0.035]"
      data-chat-workspace-drop-overlay="true"
    >
      <div
        role="status"
        className="flex items-center gap-2 rounded-full border border-primary/25 bg-background/95 px-4 py-2.5 text-sm font-medium text-foreground shadow-lg"
      >
        <PaperclipIcon className="size-4 text-primary" aria-hidden="true" />
        <T>Drop files to attach</T>
      </div>
    </div>
  );
}

/**
 * Sits `bottom` pixels up, clear of the composer and its attached banners. The summary names
 * what waits at the end of the timeline, which is out of view while it shows.
 */
export function ScrollToEndButton(props: {
  readonly bottom: number;
  readonly summary: string | null;
  readonly onScrollToEnd: () => void;
}) {
  const scroll = useStableCallback(props.onScrollToEnd);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Listen for the desktop shortcut only while this button is mounted.
  useLayoutEffect(() => {
    if (hasMacChatShortcuts()) {
      return installScrollToEndShortcut(window, scroll);
    }
  }, [scroll]);

  return (
    <div
      className="chat-scroll-to-bottom pointer-events-none absolute z-30 flex justify-center py-1.5"
      style={{ bottom: props.bottom }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              data-scroll-to-end="true"
              onPointerDown={(event) => event.preventDefault()}
              onClick={props.onScrollToEnd}
              className="pointer-events-auto"
              size="xs"
              variant="glass"
            />
          }
        >
          <ChevronDownIcon className="size-3.5" />
          <T>Scroll to end</T>
          {props.summary === null ? null : (
            <span className="text-muted-foreground">
              <span aria-hidden>· </span>
              {props.summary}
            </span>
          )}
        </TooltipTrigger>
        <TooltipPopup>
          <T>Scroll to end</T>
          {hasMacChatShortcuts() ? ` (${scrollToEndShortcut.label})` : ""}
        </TooltipPopup>
      </Tooltip>
    </div>
  );
}
