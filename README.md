# Obsidian Janus

An Obsidian plugin that loads widgets and inline UI blocks from your vault via `ui` code blocks. Each widget is plain HTML, CSS and JavaScript, rendered directly in the note inside a Shadow DOM. No iframe, no `postMessage`, no build step.

Built to let local models build custom dashboards and UIs without DataviewJS.

> **Important:** widgets and inline blocks run with full Obsidian/Electron privileges, like DataviewJS. The Shadow DOM isolates CSS and DOM, not JavaScript. Only run code you trust.

## Structure

```text
.
├── src/                    TypeScript source
├── main.js                 build output (gitignored, via npm run build)
├── manifest.json
├── styles.css
├── versions.json
├── test/                   Node tests
├── skill/                  agent skills
└── examples/vault/         demo vault with _UI/widgets
    └── _UI/
        ├── START-HERE.md   new-user guide
        ├── README.md       full API reference
        ├── LLM-GUIDE.md    instructions for a local model
        ├── lib/            shared local assets
        └── widgets/
            ├── new-note/
            ├── section-header/
            └── weather/
```

## Documentation

- New users: this README.
- Widget authors and the full API: [examples/vault/_UI/README.md](examples/vault/_UI/README.md) — the demo vault uses the legacy `_UI` folder.
- Agents that support skills: copy [`skill/janus-widgets`](skill/janus-widgets/SKILL.md) into your agent's skills folder. It contains the complete reference for building Janus widgets.
- Local models without skill support: [examples/vault/_UI/LLM-GUIDE.md](examples/vault/_UI/LLM-GUIDE.md).

## What the plugin can do

- Render widgets directly in the note, with CSS/DOM scoping via Shadow DOM.
- Render an inline HTML/CSS/JS block directly from the note with `@inline`; save it as a reusable widget later.
- Load shared vault-local classic `.js` and `.css` assets for inline blocks and widgets; remote URLs and ES modules stay blocked.
- An empty `ui` code block shows a picker with the available widgets; clicking fills in the widget name.
- A Live Preview header on each block shows a kind label (`widget` or `inline`), the id or `block`, local assets and errors, with save, folder, copy and config actions. It never appears in reading view or PDF export.
- Read: list notes and files, read text/JSON, read frontmatter and filter date ranges.
- Write: create files, overwrite, append/prepend, create folders, move and delete to the trash.
- Safe overwrite with `expectedMtime` (optimistic concurrency).
- Live events (`modify`, `create`, `delete`, `rename`, `metadata`) and temporary UI state that survives a re-render.
- No build step or framework for widgets: three files are enough.

## Installation

### Manual

1. Build the plugin (or download `main.js` from a release):

   ```powershell
   npm install
   npm run build
   ```

2. Copy `main.js`, `manifest.json` and `styles.css` to `YourVault/.obsidian/plugins/janus/`.
3. In Obsidian, go to **Settings → Community plugins**.
4. Turn restricted mode off if it is still on.
5. Reload the plugins or restart Obsidian.
6. Enable **Janus**.
7. Open **Settings → Janus** and click **Create folders** to create `Janus/widgets`, `Janus/lib` and `Janus/data`. The first **Save as widget** also creates `Janus/widgets` when needed.

`examples/vault` is the demo vault for development. Production installs do not copy it. Existing vaults with `_UI/widgets` keep working as a legacy folder.

### Developing

- `npm run dev` — esbuild in watch mode, writes `main.js`.
- `npm run build` — typecheck + production build.
- `npm run typecheck` — TypeScript checking only.
- `npm test` — build, then the Node tests.

During development you can use this repo as the plugin folder: clone or symlink it to `YourVault/.obsidian/plugins/janus/`.

## Usage

````markdown
```ui
new-note
```
````

Optional configuration:

````markdown
```ui
new-note
folder: Notes/Projects
```
````

### Inline blocks

Put `@inline` on the first line to render HTML, CSS and JavaScript directly from the note:

````markdown
```ui
@inline
<div id="inline-demo">Loading…</div>
<style>
#inline-demo { padding: 12px; border: 1px solid var(--background-modifier-border); }
</style>
<script>
document.getElementById("inline-demo").textContent = `Today: ${ui.dates.today()}`;
</script>
```
````

Detection is marker-only: an empty block shows the picker, a block starting with `@inline` is inline, and every other block is a widget. An HTML block without `@inline` shows an error with an **Add `@inline`** button; the plugin does not guess from the content.

Inline blocks use the same Shadow DOM, `ui` API, events and state as widgets. `ui.context.widget` is `"inline"` and `ui.context.config` is empty unless the block has a trailing `@config` section. Embedded `<style>`/`<script>` and vault-local classic assets are supported:

```html
<link rel="stylesheet" href="Janus/lib/shared.css">
<script src="Janus/lib/library.js"></script>
```

Assets are vault-relative; `Janus/lib/` is the convention. Remote URLs, ES modules and non-`.js`/`.css` files are rejected. The **Allow local assets** setting can disable them for inline blocks and widgets.

A rendered block does not re-run when frontmatter is edited in the Properties panel. If an inline block or widget displays frontmatter, subscribe to `ui.events.on("metadata", …)` and `ui.events.on("modify", …)` and re-render on changes to `ui.context.sourcePath`; see `_UI/README.md`.

To keep a one-off block, use the **Save as widget** icon in the block's Live Preview header or the command palette. The modal creates `Janus/widgets/<id>/` with the three widget files and can replace the block with the new widget name plus its `@config` lines.

An empty `ui` code block shows a picker with the widgets from `Janus/widgets`. The picker reads `<title>`, `<meta name="description">` and `<meta name="icon">` from `index.html`; without those tags it falls back to the folder name and the first letter of the title. Click a card to put the widget name into the code block. There is deliberately no live preview.

The demos:

- `new-note` — creates a note in the target folder with a date and an increasing number.
- `weather` — live weather via Open-Meteo (`fetch`), optionally with geolocation; the selected location is stored in the block config and the response cache in `localStorage`.
- `section-header` — editable section heading; click **Edit**, change the number/title/subtitle, and save. The text is written back to the block's `key: value` config.

````markdown
```ui
weather
latitude: 51.05
longitude: 3.72
city: Gent
```
````

`weather` accepts `latitude`, `longitude`, `city`, `units` (`metric` or `imperial`) and `refreshMinutes` (5–120). You can also type a city in the search field; that choice is written to the block config and used by that widget. The 📍 button tries browser geolocation and then falls back to IP location via `ipwho.is`; the × removes the location from the block config and falls back to the defaults.

## API in brief

```js
await ui.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15"
});
await ui.vault.read("journal/11-11-2026.md");
await ui.vault.write("Janus/data/state.json", "{}");
await ui.vault.append("inbox.md", "- new line\n");
await ui.frontmatter.update(undefined, { start: "07:30" });
await ui.vault.delete("journal/old.md");
ui.events.on("modify", payload => console.log(payload.path));
await ui.state.set("collapsed", true);
```

See `examples/vault/_UI/README.md` for all methods, options and error codes.

## Settings

Under **Settings → Janus**, grouped by Vault files, Write access, Read access, Inline blocks, Local assets and Safety:

- **Vault folder** — where widgets, shared assets and data live. Default `Janus`; **Create folders** creates `widgets`, `lib` and `data`. Existing `_UI` vaults are detected.
- **Hide the vault folder in the File explorer** — hides only the folder row; widgets, links, search and the picker keep working.
- **Write folders** — empty = whole vault, hidden folders always blocked.
- **Writable extensions** — default text and data formats.
- **Max. write size** — 1–10240 KB per write action, default 512 KB.
- **Confirm delete** — default on.
- **Readable extensions** — default including `md`, `json`, `csv`, `js`, `html`.
- **Enable inline blocks** — default on; turning it off executes no inline HTML, CSS or JavaScript.
- **Allow local assets** — default on; lets inline blocks and widgets load classic `.js`/`.css` files from the vault. Remote URLs and modules stay blocked.
- **Reset to defaults** — restores every setting above.

Each field shows the effective policy below it and reports invalid folders, extensions or sizes inline.

These settings guard write actions **via the `ui`-API**. They are not a sandbox: widget code can bypass the API and use `app` directly.

## Your own widgets

Create `Janus/widgets/<id>/` with `index.html`, `style.css` and `script.js`. The HTML is markup only; the plugin injects the CSS into a Shadow DOM and runs `script.js` with `ui`, `root`, `host`, `document` and `window`. Optionally add `<title>`, `<meta name="description">` and `<meta name="icon">` for the picker. The widget folder is configurable in **Settings → Janus**; `Janus` is the default. For an agent that supports skills, install `skill/janus-widgets`; for a local model without skill support, give it `examples/vault/_UI/LLM-GUIDE.md` as context.

For a one-off UI, skip the folder and put the whole HTML document in a `ui` block with `@inline` on the first line. The **Save as widget** action turns it into the three-file form when you want to reuse it.

## Publishing

- `manifest.json` is in the repo root; `main.js` is the build artifact.
- `versions.json` maps each plugin version to the minimum Obsidian version.
- Create a GitHub release with a tag equal to the version (without `v`) and add `manifest.json`, `main.js` and `styles.css` as assets.
- Then submit a PR to `obsidianmd/obsidian-releases`.

## Security and limitations

- Widgets and inline blocks run with full Obsidian/Electron privileges, like DataviewJS. They can access `app`, `require`, your vault, the network and your filesystem.
- The Shadow DOM isolates CSS and DOM, not JavaScript. It is not a security boundary.
- The `ui` API validates paths, extensions and sizes, but a widget can bypass it with `app`.
- Deleting goes to the trash, never permanent.
- Writing to the note the widget lives in causes a re-render; the widget is rebuilt. Use `ui.state` for UI state and notes or `Janus/data/*.json` for persistent data.
- Inline blocks are code in the note: they run as soon as the note is previewed. Only open inline code you wrote or fully reviewed.
