# Obsidian Janus

An Obsidian plugin that turns a `ui` code block into live HTML, CSS and JavaScript inside the note. Widgets are plain web code rendered in a Shadow DOM: no iframe, no `postMessage`, no build step. It exists so you and local models can build dashboards, panels and forms without DataviewJS.

> **Important:** widgets and inline blocks run with full Obsidian/Electron privileges, like DataviewJS. The Shadow DOM isolates CSS and DOM, not JavaScript. Only run code you trust.

## What it is

A note stays readable text. A `ui` block either carries the UI itself or names a widget, and Janus renders it in place, styled with Obsidian's theme variables. There is no separate app, server or compilation step: saving the widget files is enough.

## Ways to use it

### Inline block

For a one-off panel, write the HTML, CSS and JavaScript in the note:

````markdown
```ui
@inline
<div id="app"></div>
<style>
  #app { padding: 12px; }
</style>
<script>
  document.getElementById("app").textContent = `Today: ${ui.dates.today()}`;
</script>
```
````

### Named widget

For reusable UI, three files in the vault:

```text
Janus/widgets/<id>/
  index.html    markup
  style.css
  script.js
```

and a block in the note that names it:

````markdown
```ui
new-note
folder: Notes/Projects
```
````

Optional `<title>`, `<meta name="description">` and `<meta name="icon">` in `index.html` give the picker its title, text and icon.

### Picker

An empty `ui` block lists the available widgets; click a card to fill in the widget id.

## What a block can do

Through the `ui` object passed to every widget:

- **Read the vault** — list notes in a folder (optionally by date range), list any files with size and modified time, read text, read JSON, read up to 200 files in one call, check whether a path exists, inspect a file.
- **Write the vault** — create, overwrite, append, prepend, write JSON, create folders, move, delete to the trash. Writes can carry `expectedMtime`, so a widget refuses to overwrite a file that changed underneath it.
- **Frontmatter** — read a note's properties and update or delete individual keys; updates default to the note the widget lives in.
- **Open notes** — navigate to a note in the same pane or a split.
- **Live updates** — subscribe to vault events (`modify`, `create`, `delete`, `rename`) and metadata changes, so a dashboard refreshes when files change.
- **Per-widget state** — small in-memory values that survive a re-render of the block.
- **Config** — read the `key: value` lines (after the widget id, or after a trailing `@config` line in an inline block), and write them back with `ui.block.setConfig`; Janus edits the block source, keeps the widget mounted and updates `ui.context.config`.
- **Conveniences** — today's date, a toast notification, a confirm dialog, and `ui.onUnload` for cleaning up timers and listeners.
- **Local libraries** — shared classic `.js` and `.css` files from the vault. Remote URLs and ES modules are refused.

## Editing support

- A **Live Preview header** on each block: widget/inline label, id, health dot, asset and error badges, and actions — save as widget, show folder, copy source, copy widget id, edit config.
- **Save as widget** turns an inline block into the three-file form and can replace the block with the widget name and its config.
- A **config editor** where existing keys are locked (values editable, keys not renamed or removed) and new keys can be added.
- Commands to rebuild the current note, save an inline block as a widget, and create the vault folders.

## Things to know

- Deleting goes to the trash, never permanent.
- Writing to the note that holds a block re-renders it and the widget is rebuilt. Keep UI state in `ui.state`, persistent data in notes or `Janus/data/`. A write through `ui.block.setConfig` is the exception: Janus keeps the widget mounted, so its DOM and focus survive.
- A block does not re-run when properties are edited in the Properties panel; subscribe to the metadata and modify events if the UI shows frontmatter.
- Inline blocks run as soon as the note is previewed.

## Storage and settings

User content lives in a visible vault folder, `Janus` by default:

```text
Janus/
  widgets/    named widgets
  lib/        shared local .js and .css
  data/       files widgets create
```

The root is configurable in **Settings → Janus → Vault folder**, and **Create folders** creates all three. Existing vaults with `_UI/widgets` keep working as a legacy folder. The folder can be hidden from the File explorer without affecting links, search or the picker.

The other settings control write folders, writable and readable extensions, maximum write size, delete confirmation, inline blocks and local assets. Each field shows the effective policy below it and reports invalid values inline. These settings guard actions through the `ui` API only; they are not a sandbox.

## What it deliberately does not do

- It is **not a sandbox**: widget code runs with full Obsidian/Electron privileges.
- No iframe, `postMessage`, build tooling, framework, remote assets or DataviewJS.
- No built-in charting or UI toolkit; widgets use normal web APIs and Obsidian's theme variables.
- Reading view and PDF show widget content without the editing header. An empty block's picker is left out, and controls marked `class="janus-no-print"` are left out of print and PDF export.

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
7. Open **Settings → Janus** and click **Create folders**. The first **Save as widget** also creates `Janus/widgets` when needed.

`examples/vault` is the demo vault for development; production installs do not copy it.

### Developing

- `npm run dev` — esbuild in watch mode, writes `main.js`.
- `npm run build` — typecheck + production build.
- `npm run typecheck` — TypeScript checking only.
- `npm test` — build, then the Node tests.

During development you can use this repo as the plugin folder: clone or symlink it to `YourVault/.obsidian/plugins/janus/`.

## Documentation

- New users: this README.
- Widget authors and the full API: [examples/vault/_UI/README.md](examples/vault/_UI/README.md) — the demo vault uses the legacy `_UI` folder.
- Agents that support skills: [`skill/janus-quickstart`](skill/janus-quickstart/SKILL.md) for the one-page essentials, and [`skill/janus-widgets`](skill/janus-widgets/SKILL.md) for the full API reference.
- Local models without skill support: [examples/vault/_UI/LLM-GUIDE.md](examples/vault/_UI/LLM-GUIDE.md).

## Publishing

- `manifest.json` is in the repo root; `main.js` is the build artifact.
- `versions.json` maps each plugin version to the minimum Obsidian version.
- Create a GitHub release with a tag equal to the version (without `v`) and add `manifest.json`, `main.js` and `styles.css` as assets.
- Then submit a PR to `obsidianmd/obsidian-releases`.
