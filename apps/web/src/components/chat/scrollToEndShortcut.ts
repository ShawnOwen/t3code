import { scrollToEndShortcut as shortcut } from "../../chatShortcuts";

// The Quote event has a single metaKey flag. The modifier events identify the side.
export function installScrollToEndShortcut(target: Window, scroll: () => void) {
  let right = false;
  let left = false;
  function clear() {
    right = false;
    left = false;
  }
  function onKey(event: KeyboardEvent) {
    const down = event.type === "keydown";
    if (event.code === shortcut.modifier) right = down;
    if (event.code === "MetaLeft") left = down;
    if (!event.metaKey) clear();
    if (
      !down ||
      event.code !== shortcut.code ||
      !right ||
      left ||
      event.altKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.isComposing ||
      event.defaultPrevented
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) scroll();
  }
  const capture = { capture: true };
  target.addEventListener("keydown", onKey, capture);
  target.addEventListener("keyup", onKey, capture);
  target.addEventListener("blur", clear);
  return () => {
    target.removeEventListener("keydown", onKey, capture);
    target.removeEventListener("keyup", onKey, capture);
    target.removeEventListener("blur", clear);
  };
}
