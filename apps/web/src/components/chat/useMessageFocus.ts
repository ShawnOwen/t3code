import { useLayoutEffect, useRef, useState } from "react";
import { useStableCallback } from "~/hooks/useStableCallback";
import { isReadingMessage } from "../../speech/messageReadAloud";
import { installReadAloudShortcut } from "../../speech/readAloudShortcut";
import { runMessageAction } from "./MessageActions";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";

const editor = '[data-testid="composer-editor"]';
const block = "[data-chat-message-id]";

function messageId(row: MessagesTimelineRow) {
  if (row.kind === "sent-message") return row.id;
  if (row.kind === "message" && row.message.role !== "system") return row.message.id;
  return null;
}

export function useMessageFocus(
  viewport: HTMLElement | null,
  identity: string,
  rows: readonly MessagesTimelineRow[],
  reveal: (index: number) => void,
  toggleLatest: () => void,
  mac: boolean,
  threadKey = identity,
) {
  const [rowId, setRowId] = useState<string | null>(null);
  // Key repeats can arrive before the virtual list has mounted the last requested row.
  const current = useRef<string | null>(null);
  const frame = useRef(0);
  const caret = useRef<Range | null>(null);
  const returnToDraft = useStableCallback((column: HTMLElement) => {
    const draft = column.querySelector<HTMLElement>(editor);
    const saved = caret.current;
    caret.current = null;
    draft?.focus();
    if (saved && draft?.contains(saved.startContainer)) {
      window.getSelection()?.collapse(saved.startContainer, saved.startOffset);
    }
  });
  const select = useStableCallback((id: string | null) => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    current.current = id;
    setRowId(id === null ? null : (rows.find((row) => messageId(row) === id)?.id ?? null));
  });
  const find = useStableCallback((id: string) =>
    viewport?.querySelector<HTMLElement>(`[data-chat-message-id="${CSS.escape(id)}"]`),
  );
  const move = useStableCallback((direction: number, column: HTMLElement) => {
    const id = current.current;
    let index = id === null ? rows.length : rows.findIndex((row) => messageId(row) === id);
    if (index < 0) {
      select(null);
      return;
    }
    for (index += direction; index >= 0 && index < rows.length; index += direction) {
      const row = rows[index];
      const next = row && messageId(row);
      if (!next) continue;
      select(next);
      const node = find(next);
      const bounds = viewport?.getBoundingClientRect();
      const rect = node?.getBoundingClientRect();
      const bottom = column.querySelector(editor)?.getBoundingClientRect().top;
      if (
        !bounds ||
        !rect ||
        rect.top < bounds.top ||
        rect.bottom > Math.min(bounds.bottom, bottom || bounds.bottom)
      )
        reveal(index);
      let retries = 30;
      function focus() {
        const element = next && find(next);
        if (element) {
          frame.current = 0;
          element.focus({ preventScroll: true });
        } else if (--retries) frame.current = requestAnimationFrame(focus);
        else select(null);
      }
      focus();
      return;
    }
    if (direction > 0) {
      select(null);
      returnToDraft(column);
    }
  });
  const hasMessages = useStableCallback(() => rows.some((row) => messageId(row) !== null));
  const read = useStableCallback(() => {
    const id = current.current;
    if (id === null || isReadingMessage(threadKey, id)) toggleLatest();
    else {
      const element = find(id);
      if (element) runMessageAction(element, "read");
    }
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- bind native clipboard and keyboard events only for this mounted chat column
  useLayoutEffect(() => {
    const column = viewport?.closest<HTMLElement>("[data-chat-column]");
    if (!identity || !column || !viewport || column.closest("[data-side-chat-pane]")) return;
    function owns(event: Event) {
      return (
        event.target instanceof HTMLElement &&
        event.target.closest("[data-chat-column]") === column &&
        !event.target.closest("[data-side-chat-pane], [role=dialog], [role=menu]") &&
        column?.dataset.chatColumnMaximizedAway !== "true"
      );
    }
    function focusChanged(event: Event) {
      const target = event.target;
      if (target instanceof HTMLElement && viewport?.contains(target) && target.matches(block))
        select(target.dataset.chatMessageId ?? null);
      else if (current.current !== null) select(null);
    }
    function copy(event: Event) {
      const target = event.target;
      if (
        !event.defaultPrevented &&
        owns(event) &&
        target instanceof HTMLElement &&
        target.matches(block) &&
        target.dataset.chatMessageId === current.current &&
        window.getSelection()?.isCollapsed !== false &&
        runMessageAction(target, "copy")
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }
    function key(event: KeyboardEvent) {
      const target = event.target;
      if (
        !column ||
        !owns(event) ||
        !(target instanceof HTMLElement) ||
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey
      )
        return;
      if ((mac ? event.metaKey : event.ctrlKey) && !event.shiftKey && event.code === "KeyC") {
        copy(event);
        return;
      }
      if (event.metaKey || event.ctrlKey || window.getSelection()?.isCollapsed === false) return;
      const composer = target.closest(editor);
      if (!target.matches(block) && !composer && !frame.current) return;
      if (event.key === "Escape" && current.current !== null) {
        select(null);
        returnToDraft(column);
      } else {
        if (!event.shiftKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
        if (
          composer &&
          (composer.matches("[aria-controls], [aria-activedescendant], [aria-readonly=true]") ||
            composer.children.length > 1 ||
            composer.querySelector("br:not(:only-child)") ||
            (event.key === "ArrowDown" && current.current === null))
        )
          return;
        if (!hasMessages()) return;
        if (composer && current.current === null) {
          const selection = window.getSelection();
          caret.current = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
        }
        move(event.key === "ArrowUp" ? -1 : 1, column);
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    window.addEventListener("focusin", focusChanged, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("copy", copy, true);
    const dispose = mac ? installReadAloudShortcut(window, read, owns) : undefined;
    return () => {
      caret.current = null;
      dispose?.();
      window.removeEventListener("focusin", focusChanged, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("copy", copy, true);
      select(null);
    };
  }, [viewport, identity, mac, select, move, read, hasMessages, returnToDraft]);
  return { rowId, select };
}
