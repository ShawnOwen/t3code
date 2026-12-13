import { createContext, use, type KeyboardEvent, type MouseEvent } from "react";
import { useGT } from "gt-react";
import type { ContextMenuItem } from "@t3tools/contracts";
import { readLocalApi } from "~/localApi";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import {
  isReadingMessage,
  supportsMessageReadAloud,
  toggleMessageReadAloud,
} from "../../speech/messageReadAloud";
import { toastManager } from "../ui/toast";
import { useReadAloudFailure } from "./MessageReadAloudButton";
import { TimelineRowCtx } from "./timelineRowContext";

export const MessageFocusContext = createContext<((id: string) => void) | null>(null);
type MessageAction = "copy" | "read";

// Folded prompts, commentary and virtualized footers don't always mount the buttons.
// Keep full message text in React closures, never in DOM attributes.
const actions = new WeakMap<HTMLElement, (action: MessageAction) => boolean>();
export function runMessageAction(element: HTMLElement, action: MessageAction): boolean {
  return actions.get(element)?.(action) ?? false;
}

export function useMessageActions(id: string, text: string) {
  const select = use(MessageFocusContext);
  const { routeThreadKey } = use(TimelineRowCtx);
  const onFailure = useReadAloudFailure();
  const gt = useGT();

  function openMenu(event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || window.getSelection()?.isCollapsed === false) return;
    const element = event.currentTarget;
    if (
      !(event.target instanceof Element) ||
      !element.contains(event.target) ||
      event.target.closest(
        "a, button, input, textarea, select, [contenteditable=true], img, video, audio, [role=button], [role=menu]",
      )
    )
      return;
    const api = readLocalApi();
    if (!api) return;
    const items: ContextMenuItem[] = [];
    if (text || element.querySelector('[data-chat-message-action="copy"]')) {
      items.push({ id: "copy", label: gt("Copy message") });
    }
    if (text.trim() && supportsMessageReadAloud()) {
      items.push({
        id: "read",
        label: isReadingMessage(routeThreadKey, id) ? gt("Stop reading aloud") : gt("Read aloud"),
      });
    }
    const extras = new Map<string, HTMLButtonElement>();
    for (const button of element.querySelectorAll<HTMLButtonElement>(
      "button[data-chat-message-extra]",
    )) {
      const action = button.dataset.chatMessageExtra;
      const label = button.getAttribute("aria-label");
      if (action && label) {
        extras.set(action, button);
        items.push({ id: action, label, disabled: button.disabled });
      }
    }
    if (!items.length) return;
    event.preventDefault();
    event.stopPropagation();
    element.focus({ preventScroll: true });
    select?.(id);
    const rect = element.getBoundingClientRect();
    const pointer = "clientX" in event && event.button !== -1 ? event : null;
    const position = pointer
      ? { x: pointer.clientX, y: pointer.clientY }
      : { x: rect.left + 12, y: Math.max(0, rect.top) + 12 };
    void api.contextMenu.show(items, position, pointer ? "mouse" : "keyboard").then((action) => {
      if (!action || !element.isConnected || element.dataset.chatMessageId !== id) return;
      if (action === "copy" || action === "read") runMessageAction(element, action);
      else {
        const button = extras.get(action);
        if (button && element.contains(button)) button.click();
      }
    });
  }

  return {
    "data-chat-message-id": id,
    tabIndex: -1,
    "aria-haspopup": "menu" as const,
    onContextMenu: openMenu,
    onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
      if (
        event.target === event.currentTarget &&
        (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
      )
        openMenu(event);
    },
    ref(element: HTMLDivElement | null) {
      if (!element) return;
      actions.set(element, (action) => {
        if (action === "read") {
          if (!supportsMessageReadAloud() || !text.trim()) return false;
          toggleMessageReadAloud(routeThreadKey, id, text, onFailure);
          return true;
        }
        const copy = element.querySelector<HTMLButtonElement>('[data-chat-message-action="copy"]');
        if (copy) copy.click();
        else if (text)
          void writeTextToClipboard(text).catch((error) => {
            toastManager.add({
              type: "error",
              title:
                error instanceof Error
                  ? error.message
                  : gt("Failed to copy text to the clipboard."),
            });
          });
        else return false;
        return true;
      });
      return () => {
        actions.delete(element);
      };
    },
  };
}
