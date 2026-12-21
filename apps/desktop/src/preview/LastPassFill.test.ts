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
      callback(null, args[0] === "ls" ? fixture : args[0] === "status" ? "" : "fixture-password\n");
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
    expect(execFile.mock.calls.map((call) => call[1][0])).toEqual(["status", "ls", "show"]);
    expect(execFile.mock.calls[2]?.[1]).toEqual(["show", "--sync=auto", "--password", "12"]);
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
    expect(execFile).toHaveBeenCalledTimes(2);
    expect(preview.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled();
  });

  it("says the CLI is signed out and reads nothing when it has no session", async () => {
    execFile.mockImplementation((_executable, args, _options, callback) => {
      callback(
        args[0] === "status" ? Object.assign(new Error("exit 1"), { killed: false }) : null,
        "",
      );
    });
    const preview = start();
    preview.click();
    await vi.waitFor(() => expect(showErrorBox).toHaveBeenCalledOnce());
    expect(execFile).toHaveBeenCalledOnce();
    expect(showErrorBox.mock.calls[0]?.[1]).toMatch(/CLI on this Mac is signed out/);
    expect(showMessageBox).not.toHaveBeenCalled();
    expect(preview.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled();
  });

  it("reports a timeout without passing on the CLI's own output", async () => {
    execFile.mockImplementation((_executable, args, _options, callback) => {
      if (args[0] === "status") callback(null, "");
      else callback(Object.assign(new Error("account-name@example.test"), { killed: true }), "");
    });
    const preview = start();
    preview.click();
    await vi.waitFor(() => expect(showErrorBox).toHaveBeenCalledOnce());
    expect(showErrorBox.mock.calls[0]?.[1]).toBe("LastPass CLI did not answer in time. Try again.");
  });
});
