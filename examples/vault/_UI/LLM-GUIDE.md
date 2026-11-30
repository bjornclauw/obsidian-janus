# Janus — widget authoring guide for local LLMs

> This is the standalone prompt for local models. If your agent supports skills, use the `janus-widgets` skill from the Janus repository instead; it contains the complete reference.

You are writing a self-contained widget for Obsidian. The widget is plain HTML, CSS and JavaScript loaded by the Janus plugin. It is rendered directly in the note inside a Shadow DOM and has full Obsidian privileges, like DataviewJS.

The widget API is version 1. Use the methods in this guide; do not invent methods. `types/janus-widgets.d.ts` in the repository has the TypeScript signatures.

Use normal web APIs. Do not use DataviewJS.

## Output contract

Produce exactly these files inside `_UI/widgets/<widget-id>/`:

| File | Purpose |
| --- | --- |
| `index.html` | Markup only |
| `style.css` | Styling |
| `script.js` | Logic, an IIFE |

`<widget-id>`: starts with a letter or digit, then up to 47 letters, digits, `_` or `-`.

No placeholders, no `<script>` tags in `index.html`, no `widget.json`.

Add `<title>`, `<meta name="description">` and `<meta name="icon">` in the head. The empty-block picker uses them for the card; without them it falls back to the folder name and the first letter of the title. There is no live preview.

The plugin mounts the `<body>` markup into a Shadow DOM, injects `style.css`, and executes `script.js` with these parameters:

```js
((ui, root, host, document, window) => {
  // root = ShadowRoot
  // host = element in the note
  // document/window = scoped proxies
})(...);
```

Use `root.querySelector(...)` or `document.getElementById(...)`; both search inside the widget. `html, body` CSS works inside the shadow root; `:root` does not.

Scripts run after the markup is mounted. `document.readyState` is `"complete"`, and `DOMContentLoaded` listeners are fired immediately, so both `init()` and `document.addEventListener("DOMContentLoaded", init)` work.

## Inline blocks

When the user wants a one-off UI in a note, you may output a single `ui` code block instead of three widget files. It must start with `@inline` on the first line:

````markdown
```ui
@inline
<div id="app">Loading…</div>
<style>
#app { padding: 12px; }
</style>
<script>
document.getElementById("app").textContent = `Today: ${ui.dates.today()}`;
</script>
```
````

Rules:

- `@inline` must be the first line. Without it, the block is treated as a widget name and shows an error; the plugin does not guess from the HTML.
- Put one HTML document or fragment in the block, with embedded `<style>` and `<script>`. The plugin extracts them and runs the scripts with the same `ui`, `root`, `host`, `document` and `window` parameters.
- Inline config is optional. Put `@config` on its own line after the code, then `key: value` lines. `ui.context.config` gets those values, and `ui.block.setConfig` can edit them. Without `@config`, an inline block has no config and `ui.block.setConfig` returns `CONFIG_UNSUPPORTED`.
- The Live Preview header is automatic. Add `chrome: none` to the config when the design must start at the top edge; it has no effect on reading view or PDF, and `chrome` is a reserved key.
- Wrap buttons, toolbars and other controls in `<div class="janus-no-print">`; Janus hides it in print and PDF export, while the rest of the content prints.
- Set `min-height` only as an override for async or unusually tall widgets (`18rem`, `38rem`, `240px`). Janus measures the rendered widget and reuses that height for the loading skeleton while it reads files and local assets.
- Vault-local classic assets are allowed. A named widget can keep them in its own folder: `<script src="./assets/library.js"></script>` and `<link rel="stylesheet" href="./assets/shared.css">`. Inline blocks use vault-relative paths such as `_UI/lib/library.js`. Do not use remote URLs or ES modules. `@config` values are data, not asset declarations.
- If the code contains triple backticks, use four or more backticks around the `ui` block.
- Use a widget instead when the UI will be reused, needs configuration, or should appear in the picker.
- If the UI displays frontmatter, subscribe to `ui.events.on("metadata", …)` and `ui.events.on("modify", …)` and re-render. A rendered block does not re-run when the Properties panel edits frontmatter.

A classic local library looks like this once the file is in `_UI/lib/`:

```html
<script src="_UI/lib/JsBarcode.all.min.js"></script>
<link rel="stylesheet" href="_UI/lib/shared.css">
```

Local scripts and styles run in document order. Saving the block as a widget keeps those tags in `index.html` and copies `@config` lines into the replacement widget block. Inline scripts move to `script.js`, so local assets load before them after saving; put local libraries before inline scripts.

## Capabilities and responsibilities

- The widget runs in the Obsidian page with full plugin privileges. It can access `app`, `require`, the network and the filesystem.
- Prefer the `ui` API for vault work. It validates paths and keeps code portable.
- Do not use `app`, `require`, `child_process` or raw filesystem access unless the user explicitly asks for it.
- Mention any network or external-resource use clearly; offline widgets are faster and safer.
- The `ui` API is a convenience layer, not a sandbox.

## Minimal skeleton

```html
<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>My dashboard</title>
  <meta name="description" content="Short description for the picker.">
  <meta name="icon" content="🧩">
</head>
<body>
  <main id="app">
    <header class="head">
      <h2 id="title">Dashboard</h2>
      <button id="refresh" type="button">Refresh</button>
    </header>
    <div id="content">Loading…</div>
    <div id="message" role="status"></div>
  </main>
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
#app { display: flex; flex-direction: column; gap: 10px; }
.card {
  border: 1px solid var(--background-modifier-border);
  border-radius: 10px;
  padding: 12px;
  background: var(--background-secondary);
}
.muted { color: var(--text-muted); font-size: .8rem; }
button {
  font: inherit;
  border: 1px solid var(--background-modifier-border);
  background: var(--background-primary);
  color: var(--text-normal);
  border-radius: 8px;
  padding: 5px 10px;
  cursor: pointer;
}
button:hover { border-color: var(--interactive-accent); color: var(--text-accent); }
```

```js
(() => {
  const $ = id => root.querySelector("#" + id);

  function setMessage(text) {
    $("message").textContent = text || "";
  }

  async function render() {
    try {
      const notes = await ui.vault.listNotes("journal");
      const content = $("content");
      content.replaceChildren();

      const card = document.createElement("div");
      card.className = "card";
      card.textContent = `${notes.length} notes in journal`;
      content.append(card);

      setMessage("");
    } catch (error) {
      setMessage(`Error: ${error.message}`);
    }
  }

  $("refresh").addEventListener("click", render);
  render();
})();
```

## API cheat sheet

```js
// Context
ui.context.widget        // string
ui.context.sourcePath    // path of the note containing the widget
ui.context.config        // object from "key: value" lines

// Read
await ui.vault.listNotes("journal", { recursive: true })
// [{ path, name, frontmatter }]
await ui.vault.listNotes("journal", { fields: ["date", "start", "stop"] })
await ui.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15"
})
// [{ path, name, date, frontmatter }]
await ui.vault.listFiles("_UI/data")
// [{ path, name, extension, size, mtime }]
await ui.vault.read("journal/11-11-2026.md")
await ui.vault.readMany(paths)        // max 200
await ui.vault.readJSON("_UI/data/x.json")
await ui.vault.stat(path)             // { exists, type, mtime, ... } or null
await ui.vault.exists(path)

// Write
await ui.vault.create(path, text)     // fails if it exists
await ui.vault.write(path, text, { expectedMtime }) // create or overwrite
await ui.vault.append(path, text)
await ui.vault.prepend(path, text)
await ui.vault.createFolder(path)
await ui.vault.move(path, newPath)
await ui.vault.delete(path)           // trash, may ask confirmation
await ui.vault.writeJSON(path, value, { expectedMtime })

// Frontmatter
await ui.frontmatter.get(path?)                       // path defaults to sourcePath
await ui.frontmatter.update(path?, patch)             // null deletes a key

// Current widget block config
await ui.block.setConfig({ title: "Root cause", number: 2 })
await ui.block.setConfig({ subtitle: null })          // null removes the line

// Navigation and dates
await ui.navigation.open(path, { newPane: false })
await ui.dates.today()                // "2026-11-11", local time

// Events
const off = ui.events.on("modify", payload => { /* payload.path */ });
off();
// names: modify, create, delete, rename, metadata

// UI state (survives a re-render, in memory only)
await ui.state.get("collapsed")       // value or null
await ui.state.set("collapsed", true)
await ui.state.delete("collapsed")
await ui.state.clear()

// Obsidian UI
ui.notify("Saved")
await ui.confirm("Delete this note?") // boolean

// Lifecycle
ui.onUnload(() => clearInterval(timer))
```

## Network, browser APIs and Obsidian internals

Widgets run directly in the Obsidian page, so these are available:

- `fetch` for network requests (for example the Open-Meteo weather API);
- `navigator.geolocation`, `localStorage` and other browser APIs;
- `app` for Obsidian internals such as `app.commands`, `app.workspace` and `app.vault`;
- `require` on desktop.

Prefer `ui` for vault work. Use `fetch` only when the dashboard needs live external data, cache responses with `localStorage`, and clean up timers/requests with `ui.onUnload`. The `weather` widget is a working example.

## Common patterns

### Read many notes once

```js
const notes = await ui.vault.listNotes("journal");
const wanted = notes.filter(note => note.frontmatter.date);
const contents = await ui.vault.readMany(wanted.map(note => note.path));
```

Prefer `listNotes` + `readMany` over a loop of `read` calls.

### Read one week

```js
const notes = await ui.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15",
  fields: ["date", "start", "stop"]
});
// [{ path, name, date, frontmatter }]
```

The plugin filters by date, so this is much faster than listing everything and reading every file.

### Open a note on click

```js
button.addEventListener("click", () => {
  ui.navigation.open(note.path).catch(error => setMessage(error.message));
});
```

### Append a quick capture

```js
async function capture(text) {
  const value = text.trim();
  if (!value) return;
  const day = await ui.dates.today();
  await ui.vault.append("inbox.md", `- ${day} ${value}\n`);
  await ui.notify("Added to inbox");
}
```

### Safe JSON write

```js
const info = await ui.vault.stat("_UI/data/settings.json");
await ui.vault.writeJSON("_UI/data/settings.json", next, {
  expectedMtime: info ? info.mtime : null
});
```

A changed file throws `CONFLICT`; handle it and reload the data.

### Live refresh without loops

```js
let timer = null;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(render, 300);
}

for (const name of ["modify", "create", "delete", "rename"]) {
  ui.events.on(name, payload => {
    if ((payload.path || "").startsWith("journal/")) schedule();
  });
}
```

Only subscribe to what you need. Never write to the same files inside the handler that triggered the event.

### Keep a panel open across re-renders

```js
const saved = await ui.state.get("collapsed");
let collapsed = typeof saved === "boolean" ? saved : false;

function setCollapsed(value) {
  collapsed = value;
  ui.state.set("collapsed", collapsed).catch(() => {});
}
```

### Confirm before deleting

```js
const ok = await ui.confirm("Move this note to the trash?");
if (!ok) return;
await ui.vault.delete("journal/old.md");
```

## Styling rules

- Use Obsidian variables: `--background-primary`, `--background-secondary`, `--background-modifier-border`, `--text-normal`, `--text-muted`, `--text-accent`, `--interactive-accent`, `--text-on-accent`, `--color-green`, `--color-red`, `--color-orange`, `--font-text`.
- Do not set a fixed `background` on `body`; let the note show through.
- `html, body` and `:host` work inside the shadow root. `:root` does not.
- IDs are scoped per widget; `#app` is fine.
- Avoid `position: fixed`; it is relative to the Obsidian window.
- If you toggle the HTML `hidden` attribute, add `[hidden] { display: none !important; }`. An author rule such as `.row { display: flex; }` otherwise overrides the browser's `[hidden]` rule.
- Prefer semantic HTML and accessible labels.
- Respect `prefers-reduced-motion` for animations.

## Error handling

Every error message starts with a machine-readable code:

`PATH_INVALID`, `PATH_ESCAPE`, `PATH_HIDDEN`, `PATH_CONFLICT`, `PATH_IS_FOLDER`, `NOT_FOUND`, `ALREADY_EXISTS`, `ARGS_INVALID`, `OPTIONS_INVALID`, `EXTENSION_INVALID`, `READ_EXTENSION_DENIED`, `WRITE_EXTENSION_DENIED`, `WRITE_FOLDER_DENIED`, `WRITE_POLICY_INVALID`, `WRITE_TOO_LARGE`, `CONFLICT`, `CANCELLED`, `EVENT_INVALID`, `EVENT_HANDLER_INVALID`, `STATE_KEY_INVALID`, `STATE_VALUE_INVALID`, `STATE_VALUE_TOO_LARGE`, `JSON_INVALID`, `WIDGET_FILE_MISSING`.

Show the message to the user. For `CONFLICT`, reload the data before retrying.

## Important caveat

Writing to the note that contains the widget re-renders the note; the widget is rebuilt and `script.js` runs again. Keep persistent data in notes or `_UI/data/*.json`, and keep UI state in `ui.state`. Do not rely on variables surviving a re-render.

Janus shows a static loading skeleton in the new block while it reads the widget files. It measures the rendered widget and reuses that height, so you normally do not need `min-height`; use it only as an override for async or unusually tall widgets. The remount does not preserve focus, scroll or in-flight requests. Use `ui.block.setConfig` sparingly for a small durable choice; keep transient UI state in `ui.state`.

## Checklist before returning code

1. Three files, correct folder name.
2. `index.html` contains markup only, no `<script>` or `<style>` placeholders.
3. `script.js` is an IIFE and uses `ui`, `root`, `document`, `host` correctly.
4. All `ui.*` calls are awaited or have `.catch`.
5. No `app`, `require` or filesystem access unless the user explicitly asked.
6. Note content goes through `textContent`, never `innerHTML`.
7. Paths are vault-relative.
8. Event handlers are debounced and do not write to the file they watch.
9. Animations respect `prefers-reduced-motion`.
10. Timers and network requests are cleaned up with `ui.onUnload`.
