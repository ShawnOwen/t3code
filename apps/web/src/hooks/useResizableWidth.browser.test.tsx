import type { CSSProperties } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { act, render } from "../../test/render";
import { DISPLAY_LAYOUT_PERCENT } from "./useDisplayLayout";
import { usePreviewPanelInlineSize } from "./usePreviewPanelInlineSize";
import { RESIZABLE_WIDTH_PROPERTY, useResizableWidth } from "./useResizableWidth";

const STORAGE_KEY = "test:responsive-panel-width";

function Panel({ defaultWidth, maxWidth = 560 }: { defaultWidth: number; maxWidth?: number }) {
  const { width, setWidth, handlers } = useResizableWidth({
    storageKey: STORAGE_KEY,
    defaultWidth,
    minWidth: 160,
    maxWidth,
    edge: "left",
  });
  return (
    <>
      <button onClick={() => setWidth(350)}>{width}</button>
      <div role="separator" style={{ width: 8, height: 40 }} {...handlers} />
    </>
  );
}

describe("useResizableWidth", () => {
  it("follows a responsive default until the user saves a width", async () => {
    const previous = localStorage.getItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    try {
      // This hook only needs browser storage and React; no navigation is involved.
      await using screen = await render(<Panel defaultWidth={320} />, { router: false });
      expect(screen.container.textContent).toBe("320");
      await screen.rerender(<Panel defaultWidth={200} />);
      expect(screen.container.textContent).toBe("200");

      await act(() => screen.container.querySelector("button")!.click());
      await screen.rerender(<Panel defaultWidth={180} />);
      expect(screen.container.textContent).toBe("350");

      await screen.unmount();
      await using restored = await render(<Panel defaultWidth={200} maxWidth={300} />, {
        router: false,
      });
      expect(restored.container.textContent).toBe("300");
      await restored.rerender(<Panel defaultWidth={200} />);
      expect(restored.container.textContent).toBe("350");
    } finally {
      if (previous === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, previous);
    }
  });

  it("keeps the default responsive after a stationary click and persists an actual drag", async () => {
    const previous = localStorage.getItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    try {
      // This hook only needs browser storage and React; no navigation is involved.
      await using screen = await render(<Panel defaultWidth={240} />, { router: false });
      await screen.getByRole("separator").click();
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      await screen.rerender(<Panel defaultWidth={256} />);
      expect(screen.container.textContent).toBe("256");

      const handle = screen.container.querySelector<HTMLElement>('[role="separator"]')!;
      // Synthetic drag events have no active browser pointer to capture.
      using _capture = vi.spyOn(handle, "setPointerCapture").mockImplementation(() => {});
      const pointer = { bubbles: true, pointerId: 1, button: 0 };
      await act(() => {
        handle.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: 500 }));
      });
      await screen.rerender(<Panel defaultWidth={280} />);
      await act(() => {
        handle.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 500 }));
      });
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(screen.container.style.getPropertyValue(RESIZABLE_WIDTH_PROPERTY)).toBe("280px");

      await act(() => {
        handle.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: 500 }));
        handle.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 450 }));
      });
      expect(localStorage.getItem(STORAGE_KEY)).toBe("330");
      await screen.rerender(<Panel defaultWidth={200} />);
      expect(screen.container.textContent).toBe("330");
    } finally {
      if (previous === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, previous);
    }
  });
});

const PRESET_STORAGE_KEY = "test:display-layout-panel-width";

function PresetPanel({ mode }: { mode: keyof typeof DISPLAY_LAYOUT_PERCENT }) {
  const { width, handlers, observeRow } = usePreviewPanelInlineSize({
    widthStorageKey: PRESET_STORAGE_KEY,
    defaultWidthFraction: DISPLAY_LAYOUT_PERCENT[mode] / 100,
  });
  return (
    <aside
      ref={observeRow}
      style={
        {
          flexShrink: 0,
          [RESIZABLE_WIDTH_PROPERTY]: `${width}px`,
          width: `var(${RESIZABLE_WIDTH_PROPERTY})`,
        } as CSSProperties
      }
    >
      <div role="separator" style={{ width: 8, height: 40 }} {...handlers} />
    </aside>
  );
}

describe("display layout panel width", () => {
  it("sizes Files and Browser from the workspace and retains a manually resized width", async () => {
    await page.viewport(3008, 1662);
    const previous = localStorage.getItem(PRESET_STORAGE_KEY);
    localStorage.removeItem(PRESET_STORAGE_KEY);
    const row = document.createElement("div");
    row.style.cssText = "display: flex; justify-content: flex-end; width: 2748px";
    try {
      // This fixture needs actual layout and pointer handling, without a router or connected project.
      await using screen = await render(<PresetPanel mode="files" />, {
        container: row,
        router: false,
      });
      const width = () => screen.getByRole("complementary").element().getBoundingClientRect().width;
      expect(width()).toBe(1704);
      await screen.rerender(<PresetPanel mode="browser" />);
      expect(width()).toBe(1786);

      row.style.width = "2380px";
      await expect.poll(width).toBe(1547);
      const handle = screen.getByRole("separator").element() as HTMLElement;
      // Synthetic drag events have no active browser pointer to capture.
      using _capture = vi.spyOn(handle, "setPointerCapture").mockImplementation(() => {});
      const pointer = { bubbles: true, pointerId: 1, button: 0 };
      await act(() => {
        handle.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: 900 }));
        handle.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 1000 }));
      });
      expect(width()).toBe(1447);
      expect(localStorage.getItem(PRESET_STORAGE_KEY)).toBe("1447");

      row.style.width = "1000px";
      await expect.poll(width).toBe(640);
      row.style.width = "2748px";
      await expect.poll(width).toBe(1447);

      await screen.unmount();
      await using restored = await render(<PresetPanel mode="files" />, {
        container: row,
        router: false,
      });
      expect(restored.getByRole("complementary").element().getBoundingClientRect().width).toBe(
        1447,
      );
    } finally {
      if (previous === null) localStorage.removeItem(PRESET_STORAGE_KEY);
      else localStorage.setItem(PRESET_STORAGE_KEY, previous);
    }
  });
});
