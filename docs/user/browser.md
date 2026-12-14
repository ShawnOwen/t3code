# Built-in browser

T3 Code includes a built-in preview browser beside your conversation so you and your agents can inspect local dev servers, annotate UI issues, record flows, and test web apps without leaving the thread.

## Open and navigate

- Open the right panel in a thread and choose **Browser** (or click a running dev server in the thread's **Servers** list).
- **Local vs. remote**: On the desktop app, tabs for your local environment run natively. On web, mobile, or remote environments, tabs stream from the host's headless Chromium (~120 MB one-time download; see [Browser host setup](./remote-access.md#browser-host-setup)). On desktop, tabs you open for a remote environment can also load locally over the [preview tunnel](./remote-access.md#browser-on-a-remote-environment).
- **Find on page**: Press `mod+f` inside a desktop browser tab (or use its **⋮** menu if the page intercepts `mod+f`).
- **Default browser (macOS)**: You can set the desktop app as your [default web browser](./default-browser.md).

## Profiles, viewports, and settings

Configure defaults in **Settings → Browser**:

- **Browser profiles**: Maintain separate cookie/storage profiles and set a **Default browser profile**. Desktop users can copy signed-in cookies from Chrome, Safari, Firefox, Zen, Helium, or Comet ([Import browser sessions](./browser-import.md)).
- **Viewport, zoom & appearance**: Set **Default browser viewport** (fill, freeform, or phone/tablet presets with portrait/landscape rotation), **Default browser zoom**, and **Default browser appearance** (system/light/dark).
- **Links & search**: Configure **Open links in** and **Search engine**.

## Pick elements, annotate, and record

- **Element picker & annotations**: Pick elements or annotate regions on the page to attach them directly into the composer as inline context chips.
- **Screen recordings**: Record browser interactions directly from the tab toolbar. Configure **Browser recording frame rate**, **Show key presses in recordings**, and **Show mouse presses in recordings** in **Settings → Browser**.

## Agent browser access

Agents can open tabs, navigate, click, type, inspect accessibility snapshots, and take screenshots using T3 Code's `preview_*` tools.

- Toggle **Settings → Browser → Agent browser access** (per environment or project override; takes effect when the next agent session starts).
- **Floating preview**: By default, agent-opened tabs float over chat, and closing the right panel floats its browser tab (**Settings → Browser → Auto-show floating preview**). Turn this off to open agent tabs in the right panel instead and to close the panel without a float.
- **Take control**: Click **Take control** before interacting with an agent's tab, and release control when you want the agent to resume.

## Use an external browser (Comet) for agent tabs

Agent tabs can run in a Chromium browser you already have open, such as Perplexity Comet, instead of T3 Code's built-in headless browser. It is off by default and is set on the server in `~/.t3/userdata/settings.json`:

```json
{ "browserExternalCdp": { "enabled": true, "endpoint": "registry:comet-cdp" } }
```

- **Endpoint**: `registry:<key>` looks the port up in the port registry at `~/.config/equa/ports/registry.json` (or the file `T3_PORT_REGISTRY` names), so no port is written into settings. A loopback URL such as `http://127.0.0.1:<port>` also works. Only loopback addresses are accepted, and registry entries marked `reserved-never-listen` are refused.
- **Attach only**: T3 Code connects to a browser that is already running with remote debugging on. It never launches, restarts, or closes that browser.
- **Your tabs stay yours**: Each T3 browser profile gets a fresh, separate context in the external browser. T3 never opens, reads, or closes your existing tabs or cookies, and disconnects when its tabs are idle.
- **Fallback**: If the endpoint can't be resolved or reached, agent tabs use the built-in browser and the server logs a warning.
- **Switching off**: Turning the setting off, or changing the endpoint, disconnects at once and closes T3's tabs in the external browser. Switching it on applies to the next tab T3 opens once the built-in browser has gone idle.
- **Display**: While attached, agent tabs show the external browser's page in the T3 panel through the server's screencast instead of the desktop webview.
