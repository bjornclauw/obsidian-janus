# Widget lifecycle

## Script parameters

The plugin calls `script.js` with five values in scope:

```js
((ui, root, host, document, window) => {
  // ui       = the widget API
  // root     = this widget's ShadowRoot
  // host     = the widget element in the note
  // document = scoped document
  // window   = scoped window
})(...);
```

You do not need to define them yourself. An IIFE can use them directly:

```js
(() => {
  const app = root.querySelector("#app");
  app.textContent = `Widget: ${ui.context.widget}`;
})();
```

## Scoped DOM

`document` and `window` are proxies:

- `document.getElementById(id)` searches inside the widget ShadowRoot.
- `document.querySelector()` and `querySelectorAll()` search inside the widget.
- `document.body` is the widget body.
- `document.readyState` is `"complete"`.
- `document.addEventListener("DOMContentLoaded", fn)` runs `fn` immediately.
- `window.document` is the scoped document; `window.ui` is the API.
- `window.addEventListener` listeners are tracked and removed on unload.

`root` is the ShadowRoot and the clearest place to query the widget. IDs are scoped per widget, so `#app` is safe.

## Re-renders

A widget is rebuilt when Obsidian re-renders the containing note. This happens when:

- the note text is edited outside the widget;
- an inline block is replaced by **Save as widget**;
- the note is reopened or the plugin reloads.

The previous DOM and script are discarded on a rebuild. Janus uses Obsidian's normal Markdown child lifecycle; it does not move a mounted widget between render containers. Timers, listeners and requests must be cleaned up with `ui.onUnload`. Temporary UI state that should survive a re-render belongs in `ui.state`; closing and reopening a note keeps that state while Janus remains loaded, as long as the note path, block position and identity stay the same. A plugin reload clears it.

## Frontmatter changes

A rendered block does not re-run when frontmatter is edited in the Properties panel. If the UI displays frontmatter, subscribe to events and re-render with a debounce:

```js
let refreshTimer;

function onVaultChange(payload) {
  if (payload.path !== ui.context.sourcePath) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(render, 50);
}

ui.events.on("metadata", onVaultChange);
ui.events.on("modify", onVaultChange);
ui.onUnload(() => clearTimeout(refreshTimer));
```

`metadata` covers frontmatter/cache changes; `modify` covers file changes that arrive first. Both fire for every file, so check `payload.path`.

## Writing to the containing note

Writing to the note that contains the widget causes Obsidian to re-render the note. The widget is rebuilt and `script.js` runs again.

- Keep transient UI state in `ui.state`.
- Do not write on every `modify` event; compare values or debounce first.
- Do not write from an event caused by your own write without a guard.
- Keep high-frequency/transient interaction state in `ui.state`. Most durable runtime values belong in note properties; a small durable choice may be stored in block config through `ui.block.setConfig`. These writes may trigger a normal re-render; restore the display from the saved source when the script runs again.

## Cleanup

Use `ui.onUnload` for everything that would otherwise outlive the widget:

```js
const controller = new AbortController();
const timer = setInterval(refresh, 30000);

ui.onUnload(() => {
  clearInterval(timer);
  controller.abort();
  window.removeEventListener("resize", onResize);
});
```

`ui.events.on` subscriptions are also cleaned up automatically, but the returned unsubscribe function is useful when a listener is no longer needed.

## State limits

`ui.state` is memory only:

- 64 KB per value;
- 300 keys total;
- scoped to the note path, block position and identity (widget id for named widgets; inline content for inline blocks);
- unchanged by config-only edits;
- retained when a note is closed and reopened while Janus stays loaded;
- lost when the plugin reloads.

Use it for open/closed panels, selected tabs and other temporary UI state. Use note properties for most durable runtime values; a small durable choice may be kept in block config through `ui.block.setConfig`. `Janus/data/` is for files the widget creates.
