import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { lastPassMenuItem } from "./LastPassFill.ts";

const { execFile, showMessageBox, showErrorBox } = vi.hoisted(() => ({
  execFile: vi.fn(),
  showMessageBox: vi.fn(),
  showErrorBox: vi.fn(),
}));

vi.mock("node:fs", () => ({ existsSync: () => true }));
vi.mock("node:child_process", () => ({ execFile }));
vi.mock("electron", () => ({ dialog: { showMessageBox, showErrorBox } }));

const origin = "https://accounts.example.test";
const fixture = `12\towner@example.test\t${origin}/login\tTest account\n34\tother@example.test\thttps://accounts.example.test.invalid/login\tOther\n`;

function start() {
  const getURL = vi.fn(() => `${origin}/login`);
  const executeJavaScriptInIsolatedWorld = vi.fn(async () => true);
  const contents = {
    getURL,
    isDestroyed: () => false,
    mainFrame: {},
    executeJavaScriptInIsolatedWorld,
  } as unknown as Electron.WebContents;
  const parent = { isDestroyed: () => false } as Electron.BrowserWindow;
  const action = lastPassMenuItem(contents, parent);
  return {
    getURL,
    executeJavaScriptInIsolatedWorld,
    click: () => action.click?.({} as never, parent, {} as never),
  };
}

describe("LastPass fill", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    execFile.mockImplementation((_executable, args, _options, callback) => {
      callback(null, args[0] === "ls" ? fixture : "fixture-password\n");
    });
  });

  it("offers exact-origin entries and retrieves only the selected password", async () => {
    showMessageBox.mockResolvedValue({ response: 1 });
    const preview = start();
    preview.click();
    await vi.waitFor(() => expect(preview.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce());
    expect(showMessageBox.mock.calls[0]?.[1].buttons).toEqual([
      "Cancel",
      "1. owner@example.test (Test account)",
    ]);
    expect(execFile.mock.calls[1]?.[1]).toEqual(["show", "--sync=no", "--password", "12"]);
    expect(showErrorBox).not.toHaveBeenCalled();
  });

  it("does not retrieve a password after the page navigates", async () => {
    const preview = start();
    showMessageBox.mockImplementation(async () => {
      preview.getURL.mockReturnValue("https://different.example.test/");
      return { response: 1 };
    });
    preview.click();
    await vi.waitFor(() => expect(showMessageBox).toHaveBeenCalledOnce());
    expect(execFile).toHaveBeenCalledOnce();
    expect(preview.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled();
  });
});
