# UI Bridge — widget authoring guide for local LLMs

You are writing a self-contained widget for Obsidian. The widget is plain HTML, CSS and JavaScript loaded by the UI Bridge plugin. It is rendered directly in the note inside a Shadow DOM and has full Obsidian privileges, like DataviewJS.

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
  <title>Mijn dashboard</title>
  <meta name="description" content="Korte beschrijving voor de picker.">
  <meta name="icon" content="🧩">
</head>
<body>
  <main id="app">
    <header class="head">
      <h2 id="title">Dashboard</h2>
      <button id="refresh" type="button">Vernieuwen</button>
    </header>
    <div id="content">Laden…</div>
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
      card.textContent = `${notes.length} notities in journal`;
      content.append(card);

      setMessage("");
    } catch (error) {
      setMessage(`Fout: ${error.message}`);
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
await ui.vault.listNotes("journal", { fields: ["datum", "start", "stop"] })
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
await ui.ui.notify("Saved")
await ui.ui.confirm("Delete this note?") // boolean
ui.ui.resize(320)                       // no-op, kept for compatibility

// Lifecycle
ui.onUnload(() => clearInterval(timer))
```

## Network, browser APIs and Obsidian internals

Widgets run directly in the Obsidian page, so these are available:

- `fetch` for network requests (for example the Open-Meteo weather API);
- `navigator.geolocation`, `localStorage` and other browser APIs;
- `app` for Obsidian internals such as `app.commands`, `app.workspace` and `app.vault`;
- `require` on desktop.

Prefer `ui` for vault work. Use `fetch` only when the dashboard needs live external data, cache responses with `localStorage`, and clean up timers/requests with `ui.onUnload`. The `weather` and `command-center` widgets are working examples.

## Common patterns

### Read many notes once

```js
const notes = await ui.vault.listNotes("journal");
const wanted = notes.filter(note => note.frontmatter.datum);
const contents = await ui.vault.readMany(wanted.map(note => note.path));
```

Prefer `listNotes` + `readMany` over a loop of `read` calls.

### Read one week

```js
const notes = await ui.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15",
  fields: ["datum", "start", "stop"]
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
  await ui.ui.notify("Added to inbox");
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
const ok = await ui.ui.confirm("Move this note to the trash?");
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

`PATH_INVALID`, `PATH_ESCAPE`, `PATH_HIDDEN`, `PATH_CONFLICT`, `PATH_IS_FOLDER`, `NOT_FOUND`, `ALREADY_EXISTS`, `ARGS_INVALID`, `OPTIONS_INVALID`, `EXTENSION_INVALID`, `READ_EXTENSION_DENIED`, `WRITE_EXTENSION_DENIED`, `WRITE_FOLDER_DENIED`, `WRITE_POLICY_INVALID`, `WRITE_TOO_LARGE`, `CONFLICT`, `CANCELLED`, `UNKNOWN_METHOD`, `EVENT_INVALID`, `EVENT_HANDLER_INVALID`, `STATE_KEY_INVALID`, `STATE_VALUE_INVALID`, `STATE_VALUE_TOO_LARGE`, `JSON_INVALID`, `WIDGET_FILE_MISSING`.

Show the message to the user. For `CONFLICT`, reload the data before retrying.

## Important caveat

Writing to the note that contains the widget re-renders the note; the widget is rebuilt and `script.js` runs again. Keep persistent data in notes or `_UI/data/*.json`, and keep UI state in `ui.state`. Do not rely on variables surviving a re-render.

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
