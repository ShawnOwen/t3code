import { expect } from "e2e";

import { test, WEB } from "./t3.ts";

test(
  "A thread becomes an agent, the agent filter finds it, and the agent moves to another thread",
  WEB,
  async ({ t3, app, screen }) => {
    const project = await t3.project("demo");
    const first = await t3.thread({ project, title: "Release chat", messages: ["first"] });
    const second = await t3.thread({ project, title: "Fresh release chat", messages: ["first"] });
    await t3.thread({ project, title: "Unrelated work", messages: ["first"] });
    const titled = await t3.thread({
      project,
      title: "AGENT_SLACK_FLEET - routes requests",
      messages: ["first"],
    });
    await t3.open(first);
    await expect(screen.getByText("first fixture turn complete", { exact: false })).toBeVisible();

    // Set up the agent from the header menu.
    await screen.getByRole("button", "Agent: none").tap();
    await app.screenshot("header-menu");
    await screen.getByRole("menuitem", "Make this an agent…").tap();
    const dialog = screen.getByRole("dialog");
    await expect(dialog.getByRole("button", "Create agent")).toBeDisabled();
    await app.screenshot("setup-empty");
    await dialog.getByLabel("Name", { exact: true }).fill("Release Desk");
    await dialog.getByLabel("Type", { exact: true }).tap();
    await screen.getByRole("option", "Merger").tap();
    await dialog.getByLabel("Purpose", { exact: true }).fill("Ships each release.");
    await dialog.getByLabel("Instructions", { exact: true }).fill("Never skip the changelog.");
    await dialog.getByLabel("Accepts", { exact: true }).fill("Release requests");
    await dialog.getByLabel("Returns", { exact: true }).fill("A version and its notes");
    await app.screenshot("setup-filled");
    await dialog.getByRole("button", "Create agent").tap();
    await expect(screen.getByRole("button", "Main thread of the agent Release Desk")).toBeVisible();
    await app.screenshot("agent-created");

    // The filter shows only agents.
    await screen.getByRole("button", "Agents", { exact: true }).tap();
    await app.screenshot("filter-menu");
    await screen.getByRole("menuitemradio", "Agents only").tap();
    await expect(screen.getByRole("button", "Unrelated work", { exact: false })).not.toBeVisible();
    await expect(screen.getByText("Ships each release.")).toBeVisible();

    // A thread only titled like an agent is listed apart, ready to set up.
    await screen.getByRole("button", "Set up Slack Fleet as an agent").tap();
    await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue("Slack Fleet");
    await app.screenshot("agents-only-setup");
    await dialog.getByRole("button", "Cancel").tap();
    await app.screenshot("agents-only");

    // Search puts agents first.
    await screen.getByRole("combobox", "Search threads").fill("release");
    await expect(screen.getByRole("option", "Release Desk", { exact: false })).toBeVisible();
    await app.screenshot("agents-only-search");
    await screen.getByRole("button", "Clear thread search").tap();
    await screen.getByRole("button", "Agents (only agents shown)").tap();
    await screen.getByRole("menuitemradio", "All threads").tap();
    await screen.getByRole("combobox", "Search threads").fill("agent");
    await app.screenshot("search-agent");
    await screen.getByRole("button", "Clear thread search").tap();

    // Put another thread under the agent, then move the agent to it.
    await t3.open(second);
    await screen.getByRole("button", "Agent: none").tap();
    await screen.getByRole("menuitemradio", "Release Desk").tap();
    await expect(screen.getByRole("button", "Agent: Release Desk")).toBeVisible();
    await app.screenshot("child-thread");
    await screen.getByRole("button", "Agents", { exact: true }).tap();
    await screen.getByRole("menuitemradio", "Agents only").tap();
    await t3.open(titled);
    await screen.getByRole("button", "Threads of Release Desk").tap();
    await expect(screen.getByRole("button", "Fresh release chat", { exact: false })).toBeVisible();
    await app.screenshot("agents-only-expanded");
    await screen.getByRole("button", "Fresh release chat", { exact: false }).tap();
    await screen.getByRole("button", "Agents (only agents shown)").tap();
    await screen.getByRole("menuitemradio", "All threads").tap();
    await screen.getByRole("button", "Agent: Release Desk").tap();
    await app.screenshot("child-menu");
    await screen.getByRole("menuitem", "Make this Release Desk's main thread…").tap();
    await app.screenshot("move-dialog");
    await dialog.getByRole("button", "Move agent").tap();
    await expect(screen.getByRole("button", "Main thread of the agent Release Desk")).toBeVisible();
    await app.screenshot("moved");

    // A project cannot be deleted while it holds an agent, so fixture cleanup needs it gone.
    await screen.getByRole("button", "Main thread of the agent Release Desk").tap();
    await screen.getByRole("menuitem", "Remove agent").tap();
    await screen.getByRole("button", "Confirm").tap();
    await expect(screen.getByRole("button", "Agent: none")).toBeVisible();
  },
);
