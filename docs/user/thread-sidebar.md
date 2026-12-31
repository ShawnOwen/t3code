# Working with threads

Use a separate thread for each task. Choose **New worktree** when a task needs its own Git branch and working directory; threads sharing a checkout share its branch, so T3 Code blocks branch switches while one is running.

## Start a thread

- **Web and desktop**: **New thread** opens the project picker when you have multiple open projects (unless the sidebar is filtered to one project). `Shift`-click to start in the current project. To reuse an existing worktree, choose **New thread in this worktree** from the branch toolbar.
- **Mobile**: **New thread** uses the current, filtered, or last-opened project. Disable **Settings → General → Use last project** to pick every time.
- **Defaults**: New threads inherit your last model and mode unless the project sets its own model default.

### Start without a project

Threads don't require a project. Pick **No project** (or press `mod+alt+n` on web/desktop) to start a scratch thread in `~/.t3/scratch/<date>-<slug>-<id>`.

- Deleting a scratch thread leaves its folder on disk.
- Git branch, worktree, and diff controls are hidden (and scratch threads are unavailable if your T3 data directory itself is inside a Git repo).
- Choose **Turn into project** from the thread menu to promote the folder into a real project in place, then **Initialize Git** if needed.

### Start in the background and multi-model runs

- **Background start** (web/desktop): Press `Cmd+Enter` (macOS) or `Ctrl+Enter` (Windows/Linux) in a new thread to submit it and immediately open another draft with the same workspace mode and base branch.
- **Same prompt, multiple models** (web/desktop, Git projects): `Shift`-click models in a new thread's model picker to select several. Sending starts a separate thread and worktree for each model.

## Sidebar layout and organization

- **Thread view** (web and desktop): Use the sliders beside the project picker to choose **Needs approval** or **Unread only**. **Needs approval** shows threads with an outstanding approval, including a delegated approval shown on its parent. Choose **Most recent** to sort the current view by activity. Turn off the filter to show all threads in the selected projects. Your choices are stored on this device.
- **Mobile**: Choose **Needs approval** from the thread list filters. Select **All** to clear it.

- **Resize or hide** (web/desktop): Drag the sidebar's right edge past its minimum width to hide it; hover the left window edge and click or drag the handle to bring it back.
- **Drop files onto a thread** (web/desktop): Drag files from your computer onto any thread row to open it and attach them to its composer.
- **Pin and reorder**: Pin a thread from its menu (on web and desktop, also from the pin button that appears when you hover or focus its card), or drag threads between **Pinned**, **Active**, and **Settled** (or drag out of **Snoozed** to wake). On mobile, use **Arrange threads** or **Move up / Move down** in the thread menu. Custom order syncs across devices (requires an up-to-date server).
- **Undo** (web/desktop): Unpinning, settling, snoozing, archiving, or discarding a draft shows a 5-second **Undo** toast (`mod+z`).
- **Titles**: Choose **Regenerate title** from a thread's menu, or customize title style in **Settings → Threads → Text generation → Thread title instructions** (global or per-project).

### Working section (beta)

Enabled by default (**Settings → General → Working section**, per device). Unpinned threads that are actively running—or waiting on subagents, watched PRs, or monitors—collapse into a **Working** section below Active, and return to the top of Active when they finish, fail, or need input.

While enabled, Active is sorted by most recent return (manual reordering is paused until you turn it off).

### Group threads by project (beta)

Enable **Settings → Labs → Boring sidebar (group by project)** on web/desktop (per device) to group active threads into collapsible project folders. Pinned threads stay above; Snoozed and Settled stay below. In this mode, the Working section and sidebar drag-reordering are disabled (dragging a thread onto the composer still works).

## Move a thread to another project

Open the thread menu, choose **Move to project**, and select an existing project in the same environment. Review the destination folder before confirming. This also works for an eligible **No project** thread. Use **Turn into project** if you want to make its scratch folder a new project.

The thread keeps its link and history, including completed subagents that shared its scratch folder. A No project thread also keeps its linked PRs and their watch settings. Its next message starts a fresh provider conversation in the destination project root, so restate any context you want the agent to use. Files and old provider sessions stay in their original locations.

Finish or stop pending work and unbind scheduled tasks before moving an unarchived thread. Threads tied to a Git worktree, a branch pull request, a guest share, or another workspace-dependent relationship need their existing workspace. Threads already in a project must have no linked PRs to move.

## Set up a persistent agent

An agent is a role with one **main thread** that stays open as the address for its work. Use one for ongoing work that other threads send requests to.

On web and desktop, open the agent menu in the thread header (or **Agent** in the thread's menu) and choose **Make this an agent…**. To start from an empty thread, choose **New agent…** from the robot button at the top of the sidebar. Fill in:

- **Name**: The main thread is titled `AGENT_<NAME>`, so searching for "agent" finds every agent. Search lists agents above other threads.
- **Purpose**, **Accepts**, and **Returns**: What the agent does, the work it takes, and what it sends back.
- **Instructions**: Sent to the model in the main thread and in every other thread of the agent, with any provider.
- **Linked projects** and **Routes to other agents** (optional): Where it works, and which agent gets work it should pass on.

Then you can:

- **Assign threads**: Choose an agent from any thread's agent menu to put the thread under it, or **No agent** to take it out. Forks and subagents of an agent's thread join the agent.
- **See your agents**: The robot button's **Agents only** lists each agent with its purpose; select its thread count to show its other threads. Below them, **Not set up** lists threads titled like an agent (`AGENT_…`) that have no agent yet. **Set up** opens the form with the name filled in.
- **Filter**: The robot button also hides everything that belongs to an agent, or shows the threads of one agent. The choice is stored on this device and combines with the project filter.
- **Move the agent**: In a thread under the agent, choose **Make this …'s main thread…**. The old main thread stays with the agent as an ordinary thread.
- **Change or remove it**: Choose **Agent settings…** or **Remove agent** in the main thread. Removing it keeps every thread.

A main thread cannot be settled, marked done, archived, or deleted, and neither can its project be removed, until you move or remove the agent. A thread titled `AGENT_…` that is not set up as an agent is still a task. Every other session, including subagents, is a task and stays open until you mark it done. Agents work within one environment. Other agents find them and their main threads with the `t3_agent` tool, and send them work as a message to the main thread.

## Settle, snooze, and archive

| Action        | When to use       | Effect                                                                                                                                                                                                  |
| ------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Settle**    | Hide for now      | Moves to **Settled**; stays searchable; any new message reactivates it. Settle is not done. Closes idle terminals (and stops actions with `stopOnSettle: true`).                                        |
| **Snooze**    | Defer until later | Hides until wake time (thread keeps working in the background). Snooze is not done. Wakes early on approvals, questions, errors, or new messages.                                                       |
| **Mark done** | Task is finished  | Records a definition of done, settles, and archives the task so it leaves the active list. Durable agent main threads cannot be marked done.                                                            |
| **Archive**   | Out of the way    | Asks you to confirm, then leaves sidebar and search; lives in **Settings → Archive**. Refuses new messages (including from agents and scheduled tasks) until unarchived. Unarchive reopens a done task. |

> Tip: If a scheduled task targets a thread, settle it instead of archiving—archiving causes scheduled runs to fail.

### Settlement rules and hooks

- **Automatic settlement**: By default, environments settle threads after 7 days of inactivity or when their linked PR merges/closes (even while your apps are closed). Active work, pending questions/approvals, and waited-on background work block auto-settlement. Configure rules in **Settings → Threads** (per environment or **All environments**), including **Keep threads with a PR**.
- **Per-thread override**: Open a thread's menu → **Auto-settle behavior → Never** to exempt a single thread.
- **Drag-to-settle** (web/desktop): Press and drag down/up from a thread's **Settle**, **Un-settle**, or **Wake** button to act on a contiguous range (`Esc` cancels).
- **Offline settle/snooze**: Queues locally (**Pending** / **Waiting to sync**) and syncs on reconnect; remote changes take precedence if the thread changed in the meantime.
- **Worktree cleanup on settle**: Enable **Run in the thread's worktree when the thread settles** on a project action (or `"runOnSettle": true` in `t3.json`), e.g. `cargo clean`, to reclaim disk space automatically in worktree threads.

### Snooze options

Customize presets in **Settings → Threads → Snooze options** (durations like `3 hours` or times like `9:00 PM tomorrow`), or pick **Snooze → Custom…** for an exact date/time or duration. **Snooze → Indefinitely** keeps a thread snoozed until you wake it (it still wakes early on approvals, questions, errors, or new messages). Choose **Wake thread** to bring a thread back early.

## Link a pull request

The server automatically links open PRs matching an unsettled thread's branch. On web/desktop, right-click any PR link in a thread and choose **Link to thread** or **Unlink from thread** to override it. Linked PRs participate in auto-settlement.

## Find and reference work

- **Command palette** (`Cmd/Ctrl+K`): Searches threads across connected environments by title, branch, PR, project, and message contents (use `"exact phrase"` for exact matches). On mobile, use the thread list search (or `Cmd+K` on iPad with a keyboard).
- **Copy reference**: Copies the linked PR URL if one exists, otherwise a thread link that pastes into any composer as a thread chip. Use **Copy → Thread** (or **Copy thread** on mobile) to force a thread link, or **Thread ID** for scripts and the `t3` CLI.

## Usage limits, subagents, and thread details

- **Usage limits**: When a provider hits a rate/usage limit (**Limited**), press **Resume** in an empty composer after reset (or send a message). If the provider reports a reset time, choose **Resume at reset** or **Snooze until reset**—or enable defaults in **Settings → Threads** (**Resume after usage limits** / **Snooze until limits reset**).
- **Subagents**: Follow delegated work from the conversation card or **Agents**. Stopping a parent thread also stops its delegated subagents. Subagents started internally by the provider are read-only; message the parent thread instead.
- **Running dev servers** (web/desktop): The thread details card lists local servers started by the thread's terminals or Claude agent with their ports. Click one to open it in the browser panel, or **Stop** to end it (macOS/Linux only).
- **Customize thread details**: Right-click the thread details card or open **Settings → Appearance → Thread details** to show/hide rows.

## Open a thread beside the one you are in

On web and desktop, subagents, side chats, and [threads on linked machines](./remote-access.md#read-a-linked-machines-threads) open as a tab in the right panel by default so your main thread stays visible.

- Hold `Cmd`/`Ctrl` while clicking (or middle-click) to open in the main view instead.
- Change the default in **Settings → Chat → Open subagents and side chats in**.
- From a right-panel tab, choose **Open in main view** to promote it.
- On mobile, they open in the inspector where available, or full screen otherwise.

## Side chats

Ask a quick side question about a thread without polluting its history. A side chat starts with the parent thread's context, folder, model, and permissions while the parent keeps working.

- **Start** (web/desktop): Send `/side <question>` or `/btw <question>`, or choose **Side chat** from the right panel's **+** menu.
- **Find later**: Listed under **Side chats** in thread details (web/desktop) or above the composer (mobile); hidden from the main sidebar.
- **Bring results back**: Click **Add to chat** in the side chat, or `@`-mention its title in the parent composer (not readable by external OpenCode servers).
- **Lifecycle**: Closing an unused side chat deletes it. Deleting or archiving the parent thread deletes or archives its side chats.
