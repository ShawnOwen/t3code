import { readAloudShortcut as shortcut } from "../chatShortcuts";

// ArrowDown exposes only altKey. Track the physical modifier from its own event.
export function installReadAloudShortcut(
  target: Window,
  toggle: () => void,
  owns?: (event: KeyboardEvent) => boolean,
) {
  let right = false;
  let left = false;
  const clear = () => {
    right = left = false;
  };
  function keyDown(event: KeyboardEvent) {
    if (event.code === shortcut.modifier) right = true;
    if (event.code === "AltLeft") left = true;
    if (!event.altKey) clear();
    if (
      event.code !== shortcut.code ||
      !right ||
      left ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.isComposing ||
      event.defaultPrevented ||
      (owns && !owns(event))
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) toggle();
  }
  function keyUp(event: KeyboardEvent) {
    if (event.code === shortcut.modifier) right = false;
    if (event.code === "AltLeft") left = false;
    if (!event.altKey) clear();
  }
  target.addEventListener("keydown", keyDown, { capture: true });
  target.addEventListener("keyup", keyUp, { capture: true });
  target.addEventListener("blur", clear);
  return () => {
    target.removeEventListener("keydown", keyDown, { capture: true });
    target.removeEventListener("keyup", keyUp, { capture: true });
    target.removeEventListener("blur", clear);
  };
}
