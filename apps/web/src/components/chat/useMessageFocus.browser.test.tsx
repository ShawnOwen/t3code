import { MessageId } from "@t3tools/contracts";
import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { runMessageAction } from "./MessageActions";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import { useMessageFocus } from "./useMessageFocus";

vi.mock("./MessageActions", () => ({ runMessageAction: vi.fn(() => true) }));

const createdAt = "2026-12-12T12:00:00Z";
const rows = Array.from({ length: 6 }, (_, index): MessagesTimelineRow => ({
  kind: "message",
  id: `row-${index}`,
  createdAt,
  message: {
    id: MessageId.make(`message-${index}`),
    role: index % 2 ? "assistant" : "user",
    text: `Message ${index}`,
    streaming: false,
    runId: null,
    createdAt,
    updatedAt: createdAt,
  },
  showAssistantMeta: false,
  showAssistantCopyButton: false,
  assistantCopyStreaming: false,
}));
rows.splice(3, 0, { kind: "thinking", id: "thinking", createdAt });

const reveal = vi.fn();
const latest = vi.fn();
function renderChat(draft = "") {
  reveal.mockClear();
  latest.mockClear();
  vi.mocked(runMessageAction).mockClear();
  return render(<Chat draft={draft} />, { router: false });
}

function Chat({ draft = "" }: { draft?: string }) {
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const { rowId } = useMessageFocus(viewport, "thread", rows, reveal, latest, true);
  return (
    <>
      <div data-chat-column="">
        <div ref={setViewport} style={{ height: 20, overflow: "auto" }}>
          {rows.map(
            (row) =>
              row.kind === "message" && (
                <div
                  key={row.id}
                  data-chat-message-id={row.message.id}
                  data-timeline-row-id={row.id}
                  tabIndex={-1}
                  aria-current={row.id === rowId}
                >
                  {row.message.text}
                </div>
              ),
          )}
        </div>
        <div data-testid="composer-editor" contentEditable suppressContentEditableWarning>
          <p>{draft || <br />}</p>
        </div>
      </div>
      <input aria-label="Side pane" />
    </>
  );
}

const older = "{Shift>}{ArrowUp}{/Shift}";
const newer = "{Shift>}{ArrowDown}{/Shift}";
// Set the physical modifier explicitly because T3 distinguishes right and left Option.
function read() {
  const target = document.activeElement;
  if (!target) throw new Error("Missing keyboard target");
  for (const [type, key, code, altKey] of [
    ["keydown", "Alt", "AltRight", true],
    ["keydown", "ArrowDown", "ArrowDown", true],
    ["keyup", "ArrowDown", "ArrowDown", true],
    ["keyup", "Alt", "AltRight", false],
  ] as const) {
    target.dispatchEvent(
      new KeyboardEvent(type, { key, code, altKey, bubbles: true, cancelable: true }),
    );
  }
}

it("routes read and copy to the fifth message back across work rows, then clears on Escape", async () => {
  await using screen = await renderChat();
  const composer = screen.getByTestId("composer-editor");
  composer.element().focus();
  await userEvent.keyboard(older.repeat(5));
  const selected = screen.getByText("Message 1");
  await expect.element(selected).toHaveFocus();
  await expect.element(selected).toHaveAttribute("aria-current", "true");
  expect(reveal).toHaveBeenLastCalledWith(1);
  read();
  expect(runMessageAction).toHaveBeenLastCalledWith(selected.element(), "read");
  expect(latest).not.toHaveBeenCalled();
  await userEvent.keyboard("{Meta>}c{/Meta}");
  expect(runMessageAction).toHaveBeenLastCalledWith(selected.element(), "copy");
  await userEvent.keyboard("{Escape}");
  await expect.element(composer).toHaveFocus();
  await expect.element(selected).toHaveAttribute("aria-current", "false");
  read();
  expect(latest).toHaveBeenCalledTimes(1);
});

it("returns past the newest message to the draft", async () => {
  await using screen = await renderChat("Keep this draft");
  const composer = screen.getByTestId("composer-editor");
  composer.element().focus();
  window.getSelection()?.collapse(composer.element().querySelector("p")!.firstChild, 4);
  await userEvent.keyboard(older);
  await expect.element(screen.getByText("Message 5")).toHaveFocus();
  await userEvent.keyboard(newer);
  await expect.element(composer).toHaveFocus();
  await expect.element(composer).toHaveTextContent("Keep this draft");
  expect(window.getSelection()?.anchorOffset).toBe(4);
});

it("leaves side pane keys alone", async () => {
  await using screen = await renderChat();
  const input = screen.getByRole("textbox", { name: "Side pane" });
  input.element().focus();
  await userEvent.keyboard(older);
  read();
  await expect.element(input).toHaveFocus();
  expect(reveal).not.toHaveBeenCalled();
  expect(runMessageAction).not.toHaveBeenCalled();
  expect(latest).not.toHaveBeenCalled();
});
