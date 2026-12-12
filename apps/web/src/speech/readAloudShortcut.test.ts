import { expect, it, vi } from "vite-plus/test";
import { installReadAloudShortcut } from "./readAloudShortcut";

it("captures only unmodified right Option + Down, once per press and only until teardown", () => {
  const target = new EventTarget();
  const toggle = vi.fn();
  const dispose = installReadAloudShortcut(target as Window, toggle);
  function press(code: string, flags: Partial<KeyboardEvent> = {}, type = "keydown") {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      code,
      altKey: true,
      ...flags,
    });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }
  press("AltLeft");
  expect(press("ArrowDown")).toBe(false);
  press("AltLeft", { altKey: false }, "keyup");
  press("AltRight");
  for (const flag of ["ctrlKey", "metaKey", "shiftKey", "isComposing"]) {
    expect(press("ArrowDown", { [flag]: true })).toBe(false);
  }
  expect(press("ArrowUp")).toBe(false);
  expect(press("ArrowDown")).toBe(true);
  expect(press("ArrowDown", { repeat: true })).toBe(true);
  expect(toggle).toHaveBeenCalledTimes(1);
  expect(press("ArrowDown")).toBe(true);
  press("AltRight", { altKey: false }, "keyup");
  expect(press("ArrowDown")).toBe(false);
  press("AltRight");
  target.dispatchEvent(new Event("blur"));
  expect(press("ArrowDown")).toBe(false);
  dispose();
  press("AltRight");
  expect(press("ArrowDown")).toBe(false);
  expect(toggle).toHaveBeenCalledTimes(2);
});
