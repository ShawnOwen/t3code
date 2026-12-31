import { describe, expect, it } from "vite-plus/test";

import { isDurableAgentMain, isTaskDone, isTaskThread } from "./threadLifecycle.ts";

describe("thread lifecycle classification", () => {
  it("treats only agent mains as durable", () => {
    expect(isDurableAgentMain({ agent: { kind: "main" } })).toBe(true);
    expect(isTaskThread({ agent: { kind: "main" } })).toBe(false);
    expect(isTaskThread({ agent: { kind: "child" } })).toBe(true);
    expect(isTaskThread({})).toBe(true);
  });

  it("does not treat settle or a missing timestamp as done", () => {
    expect(isTaskDone({})).toBe(false);
    expect(isTaskDone({ taskDoneAt: null })).toBe(false);
    expect(isTaskDone({ taskDoneAt: "2026-12-31T00:00:00.000Z" })).toBe(true);
  });
});
