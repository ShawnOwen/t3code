import "~/index.css";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { MessageReadAloudButton } from "./MessageReadAloudButton";
import { ScrollToEndButton } from "./TimelineOverlays";
import { stopMessageReadAloud } from "../../speech/messageReadAloud";

vi.mock(import("../../env"), async (original) => ({ ...(await original()), isElectron: true }));
vi.mock("./timelineRowContext", async () => {
  const { createContext } = await import("react");
  return { TimelineRowCtx: createContext({ routeThreadKey: "test-thread" }) };
});

function popup() {
  return document.querySelector('[data-slot="tooltip-popup"]')?.textContent;
}

it("shows the right Command shortcut on hover and invokes the scroll action", async () => {
  using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  const scroll = vi.fn();
  await using screen = await render(
    <ScrollToEndButton bottom={20} summary={null} onScrollToEnd={scroll} />,
  );
  const button = screen.getByRole("button", { name: "Scroll to end" });
  await userEvent.hover(button);
  await vi.waitFor(() => expect(popup()).toBe("Scroll to end (Right ⌘')"));
  for (const code of ["MetaRight", "Quote"])
    window.dispatchEvent(new KeyboardEvent("keydown", { code, metaKey: true, cancelable: true }));
  expect(scroll).toHaveBeenCalledOnce();
  await button.click();
  expect(scroll).toHaveBeenCalledTimes(2);
});

it("distinguishes latest-reply playback from the speaker button on keyboard focus", async () => {
  using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  using _voices = vi
    .spyOn(window.speechSynthesis, "getVoices")
    .mockReturnValue([
      { default: true, lang: "en-US", localService: true, name: "Test", voiceURI: "test" },
    ]);
  using _voice = vi
    .spyOn(SpeechSynthesisUtterance.prototype, "voice", "set")
    .mockImplementation(() => {});
  using _speak = vi.spyOn(window.speechSynthesis, "speak").mockImplementation(() => {});
  await using screen = await render(<MessageReadAloudButton messageId="reply" text="Example" />);
  await userEvent.keyboard("{Tab}");
  await vi.waitFor(() => expect(popup()).toContain("Read latest reply (Right ⌥↓)"));
  try {
    await userEvent.keyboard("{Enter}");
    await userEvent.hover(screen.getByRole("button", { name: "Stop reading aloud" }));
    await vi.waitFor(() => expect(popup()).toContain("Pause or resume (Right ⌥↓)"));
  } finally {
    stopMessageReadAloud();
  }
});

it("omits the desktop shortcut on other platforms", async () => {
  using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux");
  await using screen = await render(
    <ScrollToEndButton bottom={20} summary={null} onScrollToEnd={vi.fn()} />,
  );
  await userEvent.hover(screen.getByRole("button", { name: "Scroll to end" }));
  await vi.waitFor(() => expect(popup()).toBe("Scroll to end"));
});
