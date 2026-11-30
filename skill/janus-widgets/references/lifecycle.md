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

A config write from the widget itself (`ui.block.setConfig`) also re-renders the block, but Janus carries the existing Shadow DOM into the new block element. The script does not run again and `ui.context.config` is updated in place, so the DOM, focus and timers survive.

The previous DOM and script are discarded on a normal rebuild. Timers, listeners and requests must be cleaned up with `ui.onUnload`. UI state that should survive belongs in `ui.state`; persistent data belongs in the vault.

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
- Config changes through `ui.block.setConfig` are the exception: Janus keeps the current widget mounted, so its DOM and focus survive and you update the UI yourself from the new values.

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
- scoped to the same note plus the same code block content;
- lost when the plugin reloads.

Use it for open/closed panels, selected tabs and other UI state. Use a note or `Janus/data/*.json` for data that must survive a reload.
