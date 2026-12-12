import { expect, it, vi } from "vite-plus/test";
import { installScrollToEndShortcut } from "./scrollToEndShortcut";

function setup() {
  const target = new EventTarget();
  const scroll = vi.fn();
  const dispose = installScrollToEndShortcut(target as Window, scroll);
  function press(code: string, flags: Partial<KeyboardEvent> = {}, type = "keydown") {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      code,
      key: code === "Quote" ? "'" : code === "Backquote" ? "`" : "Meta",
      metaKey: true,
      ...flags,
    });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return { target, scroll, dispose, press };
}

it("scrolls once per right Command + apostrophe press", () => {
  const { press, scroll, dispose } = setup();
  press("MetaRight");
  expect(press("Quote")).toBe(true);
  press("Quote", { repeat: true });
  expect(scroll).toHaveBeenCalledTimes(1);
  press("Quote", {}, "keyup");
  expect(press("Quote")).toBe(true);
  expect(scroll).toHaveBeenCalledTimes(2);
  dispose();
});

it("leaves typing, left Command, other chords and composition alone", () => {
  const { press, scroll, dispose } = setup();
  expect(press("Quote", { metaKey: false })).toBe(false);
  press("MetaLeft");
  expect(press("Quote")).toBe(false);
  press("MetaLeft", { metaKey: false }, "keyup");
  press("MetaRight");
  expect(press("Backquote")).toBe(false);
  for (const flag of ["altKey", "ctrlKey", "shiftKey", "isComposing"]) {
    expect(press("Quote", { [flag]: true })).toBe(false);
  }
  expect(scroll).not.toHaveBeenCalled();
  dispose();
});

it("forgets right Command on release or blur and stops listening when the button unmounts", () => {
  const { target, press, scroll, dispose } = setup();
  press("MetaRight");
  press("MetaRight", { metaKey: false }, "keyup");
  expect(press("Quote")).toBe(false);
  press("MetaRight");
  target.dispatchEvent(new Event("blur"));
  expect(press("Quote")).toBe(false);
  dispose();
  press("MetaRight");
  expect(press("Quote")).toBe(false);
  expect(scroll).not.toHaveBeenCalled();
});
