# Obsidian Janus

An Obsidian plugin that loads widgets from your vault via `ui` code blocks. Each widget is plain HTML, CSS and JavaScript, rendered directly in the note inside a Shadow DOM. No iframe, no `postMessage`, no build step.

Built to let local models build custom dashboards and UIs without DataviewJS.

> **Important:** widgets run with full Obsidian/Electron privileges, like DataviewJS. The Shadow DOM isolates CSS and DOM, not JavaScript. Only run widgets you trust.

## Structure

```text
.
├── src/                    TypeScript source
├── main.js                 build output (gitignored, via npm run build)
├── manifest.json
├── styles.css
├── versions.json
├── test/                   Node tests
└── examples/vault/         demo vault with _UI/widgets
    └── _UI/
        ├── README.md       full API reference
        ├── LLM-GUIDE.md    instructions for a local model
        └── widgets/
            ├── new-note/
            └── weather/
```

## What the plugin can do

- Render widgets directly in the note, with CSS/DOM scoping via Shadow DOM.
- An empty `ui` code block shows a picker with the available widgets; clicking fills in the widget name.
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
3. Copy `examples/vault/_UI` to the root of your vault.
4. In Obsidian, go to **Settings → Community plugins**.
5. Turn restricted mode off if it is still on.
6. Reload the plugins or restart Obsidian.
7. Enable **Janus**.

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

An empty `ui` code block shows a picker with the widgets from `_UI/widgets`. The picker reads `<title>`, `<meta name="description">` and `<meta name="icon">` from `index.html`; without those tags it falls back to the folder name and the first letter of the title. Click a card to put the widget name into the code block. There is deliberately no live preview.

The demos:

- `new-note` — creates a note in the target folder with a date and an increasing number.
- `weather` — live weather via Open-Meteo (`fetch`), optionally with geolocation and cache in `localStorage`.

````markdown
```ui
weather
latitude: 51.05
longitude: 3.72
city: Gent
```
````

`weather` accepts `latitude`, `longitude`, `city`, `units` (`metric` or `imperial`) and `refreshMinutes` (5–120). You can also type a city in the search field; that choice is stored globally in `localStorage` and used by new weather widgets. The 📍 button tries browser geolocation and then falls back to IP location via `ipwho.is`; the × clears the saved location and falls back to the code block.

## API in brief

```js
await ui.vault.listNotes("journal", {
  from: "2026-11-09",
  to: "2026-11-15"
});
await ui.vault.read("journal/11-11-2026.md");
await ui.vault.write("_UI/data/state.json", "{}");
await ui.vault.append("inbox.md", "- new line\n");
await ui.frontmatter.update(undefined, { start: "07:30" });
await ui.vault.delete("journal/old.md");
ui.events.on("modify", payload => console.log(payload.path));
await ui.state.set("collapsed", true);
```

See `examples/vault/_UI/README.md` for all methods, options and error codes.

## Settings

Under **Settings → Janus**, grouped by Write access, Read access and Safety:

- **Write folders** — empty = whole vault, hidden folders always blocked.
- **Writable extensions** — default text and data formats.
- **Max. write size** — 1–10240 KB per write action, default 512 KB.
- **Confirm delete** — default on.
- **Readable extensions** — default including `md`, `json`, `csv`, `js`, `html`.
- **Reset to defaults** — restores every setting above.

Each field shows the effective policy below it and reports invalid folders, extensions or sizes inline.

These settings guard write actions **via the `ui`-API**. They are not a sandbox: widget code can bypass the API and use `app` directly.

## Your own widgets

Create `_UI/widgets/<id>/` with `index.html`, `style.css` and `script.js`. The HTML is markup only; the plugin injects the CSS into a Shadow DOM and runs `script.js` with `ui`, `root`, `host`, `document` and `window`. Optionally add `<title>`, `<meta name="description">` and `<meta name="icon">` for the picker. Give a local model `examples/vault/_UI/LLM-GUIDE.md` as context and ask for those three files.

## Publishing

- `manifest.json` is in the repo root; `main.js` is the build artifact.
- `versions.json` maps each plugin version to the minimum Obsidian version.
- Create a GitHub release with a tag equal to the version (without `v`) and add `manifest.json`, `main.js` and `styles.css` as assets.
- Then submit a PR to `obsidianmd/obsidian-releases`.

## Security and limitations

- Widgets run with full Obsidian/Electron privileges, like DataviewJS. They can access `app`, `require`, your vault, the network and your filesystem.
- The Shadow DOM isolates CSS and DOM, not JavaScript. It is not a security boundary.
- The `ui` API validates paths, extensions and sizes, but a widget can bypass it with `app`.
- Deleting goes to the trash, never permanent.
- Writing to the note the widget lives in causes a re-render; the widget is rebuilt. Use `ui.state` for UI state and notes or `_UI/data/*.json` for persistent data.
- Only run widgets you wrote yourself or fully reviewed.
