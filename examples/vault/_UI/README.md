# Janus widgets

This folder contains the HTML/CSS/JavaScript widgets loaded by the Janus plugin.

Widgets are rendered **directly** in the note, inside a Shadow DOM. That means:

- no iframe and no `postMessage`;
- no build step, no framework;
- CSS and DOM are scoped per widget;
- widget JavaScript runs with full Obsidian privileges, like DataviewJS.

The `ui` API is a convenience layer for vault access. It is **not a sandbox**: widget code can also directly access `app`, `require`, the network and your filesystem. Only run widgets you trust.

## Demo widgets

- `new-note` — creates a note in the target folder with a date and an increasing number.
- `weather` — fetches Open-Meteo data via `fetch`, optionally uses geolocation (browser or IP), stores a manually chosen city globally in `localStorage` and caches the weather data.

`new-note` shows how to create a complete note with the `ui` API. `weather` shows what direct access makes possible: network requests, geolocation and persistent browser storage.

## File structure

```text
_UI/widgets/<widget-id>/
├── index.html      markup
├── style.css       styling
└── script.js       logic
```

`<widget-id>` must start with a letter or digit, followed by letters, digits, `_` and `-` (max. 48 characters).

`index.html` is markup only. No placeholders needed. The plugin:

1. reads the three files;
2. creates a host element with a Shadow DOM;
3. injects `style.css` into the Shadow DOM;
4. puts the `<body>` content into the Shadow DOM;
5. runs `script.js` with `ui`, `root`, `host`, `document` and `window`.

The `document` and `window` objects your script receives are scoped proxies. `document.getElementById()` searches inside the widget, and `document.body` is the widget body. `root` is the ShadowRoot and `host` is the element in the note.

## Use in a note

````markdown
```ui
new-note
```
````

Optional configuration goes as `key: value` lines under the widget name:

````markdown
```ui
new-note
folder: Notes/Projects
```
````

The values `true`/`false` become booleans, numbers become numbers, the rest stays text. The configuration is available as `ui.context.config`. A `height` is not needed; the widget grows with the note.

## Picker

An empty `ui` code block shows a picker with all valid widgets from `_UI/widgets`. Click a card to put the widget name into the code block; the indentation of the fence is preserved.

The picker reads optional info from `index.html`:

```html
<title>New work inspection</title>
<meta name="description" content="Creates a note in the target folder with an increasing number.">
<meta name="icon" content="＋">
```

Without these tags the picker falls back to the folder name and the first letter of the title. There is deliberately no live preview; only title, description and icon.

## Quick start

```html
<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>My widget</title>
  <meta name="description" content="Short description for the picker.">
  <meta name="icon" content="🧩">
</head>
<body>
  <main id="app">Loading…</main>
</body>
</html>
```

```css
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: transparent;
  color: var(--text-normal);
  font-family: var(--font-text);
}
```

```js
(async () => {
  const notes = await ui.vault.listNotes("journal");
  const app = document.getElementById("app");
  app.textContent = `${notes.length} notes`;
})();
```

`root.querySelector("#app")` also works and is the clearest way to search inside the widget.

## Script parameters

```js
((ui, root, host, document, window) => {
  // root   = ShadowRoot of this widget
  // host   = element in the note
  // document/window = scoped proxies
})(...);
```

The plugin calls your script with those parameters. You do not need to define them yourself; just use them in your IIFE:

```js
(() => {
  const app = root.querySelector("#app");
  app.textContent = `Widget: ${ui.context.widget}`;
})();
```

## `ui.context`

| Field | Meaning |
| --- | --- |
| `widget` | Name of the widget (folder name). |
| `sourcePath` | Path of the note containing the widget. |
| `config` | Object with the `key: value` lines from the code block. |

## `ui.vault`

All paths are relative to the vault and use `/`. Paths with `..`, hidden folders (`.obsidian`, `.trash`, …) and colons are rejected.

| Method | Result |
| --- | --- |
| `listNotes(folder = "", options?)` | `[{ path, name, frontmatter, date? }]` for Markdown files. |
| `listFiles(folder = "", options?)` | `[{ path, name, extension, size, mtime }]`. |
| `read(path)` | Text content. Only extensions from the read list. |
| `readMany(paths)` | `[{ path, content }]`, max. 200 paths. |
| `readJSON(path)` | Parsed JSON. |
| `stat(path)` | `{ exists, path, type, size?, mtime?, ctime?, extension? }`, or `null`. |
| `exists(path)` | `true`/`false`. |
| `create(path, content)` | `{ path, mtime, created: true }`; fails if the file exists. |
| `write(path, content, options?)` | `{ path, mtime, created }`; creates or overwrites. |
| `append(path, text)` | `{ path, mtime, created }`. |
| `prepend(path, text)` | `{ path, mtime, created }`. |
| `createFolder(path)` | `{ path }`; creates intermediate folders. |
| `move(path, newPath)` | `{ path, oldPath }`; updates internal links. |
| `delete(path)` | `true`; moves to the trash. |
| `writeJSON(path, value, options?)` | Like `write`, with `JSON.stringify(value, null, 2)`. |

`options.recursive` defaults to `true`. With `false` only direct children of the folder are returned.

`options.fields` limits the returned frontmatter to those keys, for example `{ fields: ["date", "start", "stop"] }`.

`options.from` and `options.to` (`YYYY-MM-DD`) filter on `options.dateField` (default `date`) or, if that is missing, on a `DD-MM-YYYY` file name.

### Safe overwrite

```js
const info = await ui.vault.stat("_UI/data/dashboard.json");
await ui.vault.write("_UI/data/dashboard.json", next, {
  expectedMtime: info ? info.mtime : null
});
```

If the `mtime` does not match, the write fails with `CONFLICT`. Without `expectedMtime`, `write` overwrites without checking.

## `ui.frontmatter`

```js
const fm = await ui.frontmatter.get();                    // current note
const fm = await ui.frontmatter.get("journal/11-11-2026.md");

await ui.frontmatter.update("journal/11-11-2026.md", {
  start: "07:30",
  stop: "16:00",
  absent: null                                            // null deletes the property
});
```

`update` uses Obsidian's `processFrontMatter`, so YAML stays intact.

## `ui.navigation`

```js
await ui.navigation.open("journal/12-11-2026.md");
await ui.navigation.open("journal/12-11-2026.md", { newPane: true });
```

Markdown notes only.

## `ui.dates`

```js
const today = await ui.dates.today(); // "2026-11-11", local time
```

## `ui.events`

```js
const off = ui.events.on("modify", payload => {
  console.log(payload.path);
});

off(); // stop listening
```

Available events:

| Event | Payload |
| --- | --- |
| `modify` | `{ path }` |
| `create` | `{ path }` |
| `delete` | `{ path }` |
| `rename` | `{ path, oldPath }` |
| `metadata` | `{ path }` (frontmatter/cache may have changed) |

`on` returns a function to unsubscribe. The plugin cleans up subscriptions when the widget is re-rendered. Debounce your refresh action, because Obsidian may send multiple events in quick succession.

## `ui.state`

Small, temporary storage that survives a re-render of the note:

```js
const saved = await ui.state.get("collapsed"); // value or null
await ui.state.set("collapsed", true);
await ui.state.delete("collapsed");
await ui.state.clear();
```

- Lives in the plugin's memory, not in the vault.
- Max. 64 KB per value, 300 keys in total.
- Scope: the same note + the same code block content.
- Disappears when the plugin is reloaded.
- Use it for UI state (open/closed, selected tab), not for persistent data. Write that to a note or `_UI/data/*.json`.

## `ui.ui`

```js
await ui.ui.notify("Saved");
const ok = await ui.ui.confirm("Move this note to the trash?");
ui.ui.resize(320); // compatibility; no longer has any effect
```

- `notify(message)` shows an Obsidian notice.
- `confirm(message)` shows a modal confirmation and returns `true`/`false`.
- `resize(height)` is a no-op; the widget grows automatically.

## `ui.onUnload`

```js
ui.onUnload(() => clearInterval(timer));
```

Registers a callback that runs when the widget disappears from the note or is re-rendered. Use it for timers, fetch aborts and global listeners. The function returns an unsubscribe function.

## Write policy (plugin settings)

These settings restrict write actions **via the ui-API**. They are not a security boundary: widget code can bypass the API and use `app` directly.

- **Write folders** — empty means the whole vault, except hidden folders.
- **Writable extensions** — default `md,txt,json,csv,tsv,yaml,yml`.
- **Max. write size** — 1–10240 KB per write action, default 512 KB. The settings tab shows the effective value.
- **Confirm delete** — default on; the plugin asks itself, even if the widget does not.
- **Reset to defaults** — restores every setting above.

Deleting always moves to the trash (system trash, with Obsidian's `.trash` as fallback).

## Error codes

Error messages start with a code, for example `PATH_INVALID: ...`.

`PATH_INVALID`, `PATH_ESCAPE`, `PATH_HIDDEN`, `PATH_CONFLICT`, `PATH_IS_FOLDER`, `NOT_FOUND`, `ALREADY_EXISTS`, `ARGS_INVALID`, `OPTIONS_INVALID`, `EXTENSION_INVALID`, `READ_EXTENSION_DENIED`, `WRITE_EXTENSION_DENIED`, `WRITE_FOLDER_DENIED`, `WRITE_POLICY_INVALID`, `WRITE_TOO_LARGE`, `CONFLICT`, `CANCELLED`, `EVENT_INVALID`, `EVENT_HANDLER_INVALID`, `STATE_KEY_INVALID`, `STATE_VALUE_INVALID`, `STATE_VALUE_TOO_LARGE`, `JSON_INVALID`, `WIDGET_FILE_MISSING`.

## Recipes

### Dashboard over your journal

```js
const notes = await ui.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15",
  fields: ["date", "start", "stop"]
});
// [{ path, name, date, frontmatter }]
```

The plugin filters by date and reads only the notes within the range. Use `readMany` only if you really need the full content of several notes.

### Quick capture into an inbox

```js
async function capture(text) {
  const day = await ui.dates.today();
  await ui.vault.append("inbox.md", `- ${day} ${text}\n`);
  await ui.ui.notify("Added to inbox");
}
```

### Live refresh

```js
let timer;
const schedule = () => {
  clearTimeout(timer);
  timer = setTimeout(refresh, 300);
};

for (const name of ["modify", "create", "delete", "rename"]) {
  ui.events.on(name, payload => {
    if ((payload.path || "").startsWith("journal/")) schedule();
  });
}
```

## Styling and DOM

- Use Obsidian variables: `--background-primary`, `--background-secondary`, `--background-modifier-border`, `--text-normal`, `--text-muted`, `--text-accent`, `--interactive-accent`, `--text-on-accent`, `--color-green`, `--color-red`, `--color-orange`, `--font-text`.
- The widget CSS lives in a Shadow DOM. `html, body` and `:host` work; `:root` does not.
- `position: fixed` is relative to the Obsidian window, not the widget. Avoid it.
- IDs are scoped per widget; you can simply use `#app`.
- The widget inherits the note width. Use a grid that also works on narrow screens.

## Important: writing to the containing note

If a widget writes to the note it lives in, Obsidian re-renders the note. The widget is rebuilt and `script.js` runs again. Keep UI state in `ui.state` or make the widget stateless. Avoid loops: do not write again on every `modify` event.

## Security

- Widgets run with full Obsidian/Electron privileges, like DataviewJS.
- They can directly access `app`, `require`, your vault, the network and your filesystem.
- The Shadow DOM isolates CSS and DOM, not JavaScript.
- `ui` paths, extensions and size limits are guardrails for the `ui` API, not a sandbox.
- Only run widgets you wrote yourself or fully reviewed.
