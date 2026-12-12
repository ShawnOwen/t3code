import { MessageId } from "@t3tools/contracts";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { TimelineEntry } from "../session-logic";
import {
  isReadingMessage,
  stopMessageReadAloud,
  toggleLatestReadAloud,
  toggleMessageReadAloud,
} from "./messageReadAloud";

function entry(
  id: string,
  role: "user" | "assistant" = "assistant",
  streaming = false,
): TimelineEntry {
  const createdAt = "2026-01-01T00:00:00Z";
  return {
    id,
    createdAt,
    kind: "message",
    message: {
      id: MessageId.make(id),
      text: id === "blank" ? "  " : id + ".",
      role,
      streaming,
      runId: null,
      createdAt,
      updatedAt: createdAt,
    },
  };
}

function setup() {
  class Utterance {
    readonly text: string;
    constructor(text: string) {
      this.text = text;
    }
  }
  const events = new EventTarget();
  const synthesis = Object.assign(events, {
    getVoices: vi.fn(() => [{ localService: true, default: true, lang: "en-US" }]),
    speak: vi.fn<(utterance: SpeechSynthesisUtterance) => void>(),
    pause: vi.fn(() => {
      synthesis.paused = true;
    }),
    resume: vi.fn(() => {
      synthesis.paused = false;
    }),
    paused: false,
    cancel: vi.fn(),
  });
  vi.stubGlobal("window", {
    SpeechSynthesisUtterance: Utterance,
    speechSynthesis: synthesis,
    setTimeout,
    clearTimeout,
  });
  vi.stubGlobal("document", { documentElement: { lang: "en-US" } });
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  const failure = vi.fn();
  const toggle = (thread = "a") => toggleLatestReadAloud(thread, [entry("answer")], failure);
  return { synthesis, toggle, failure };
}

afterEach(() => {
  stopMessageReadAloud();
  vi.unstubAllGlobals();
});

it("selects the last completed nonempty assistant reply", () => {
  const { synthesis, failure } = setup();
  toggleLatestReadAloud(
    "a",
    [
      entry("old"),
      entry("latest"),
      entry("blank"),
      entry("question", "user"),
      entry("partial", "assistant", true),
    ],
    failure,
  );
  expect(synthesis.speak).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ text: "latest." }),
  );
  expect(isReadingMessage("a", "latest")).toBe(true);
  expect(failure).not.toHaveBeenCalled();
});

it("pauses and resumes the same utterance, keeping the message button as stop", () => {
  const { synthesis, toggle, failure } = setup();
  toggle();
  toggle();
  expect(synthesis.pause).toHaveBeenCalledOnce();
  toggle();
  expect(synthesis.resume).toHaveBeenCalledOnce();
  expect(synthesis.speak).toHaveBeenCalledOnce();
  expect(synthesis.cancel).not.toHaveBeenCalled();
  toggleMessageReadAloud("a", "answer", "answer.", failure);
  expect(synthesis.cancel).toHaveBeenCalledOnce();
  expect(isReadingMessage("a", "answer")).toBe(false);
});

it("starts a new thread's reply even when the previous thread has the same message ID", () => {
  const { synthesis, toggle, failure } = setup();
  toggleMessageReadAloud("a", "answer", "First.", failure);
  toggle("b");
  expect(synthesis.cancel).toHaveBeenCalledOnce();
  expect(synthesis.speak).toHaveBeenCalledTimes(2);
  expect(isReadingMessage("b", "answer")).toBe(true);
});

it("keeps a delayed voice silent until the shortcut resumes playback", () => {
  const { synthesis, toggle, failure } = setup();
  synthesis.getVoices.mockReturnValueOnce([]);
  toggle();
  toggle();
  synthesis.dispatchEvent(new Event("voiceschanged"));
  expect(synthesis.speak).not.toHaveBeenCalled();
  toggle();
  expect(synthesis.speak).toHaveBeenCalledOnce();
  expect(failure).not.toHaveBeenCalled();
});
