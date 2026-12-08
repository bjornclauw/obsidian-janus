# Obsidian Janus

An Obsidian plugin that turns a `janus` code block into live HTML, CSS and JavaScript inside the note. Widgets are plain web code rendered in a Shadow DOM: no iframe, no `postMessage`, no build step. It exists so you and local models can build dashboards, panels and forms without DataviewJS.

> **Important:** widgets and inline blocks run with full access to Obsidian (the `app` object, the network and your vault), like DataviewJS. The Shadow DOM isolates CSS and DOM, not JavaScript. Only run code you trust.

## What it is

A note stays readable text. A `janus` block either carries the UI itself or names a widget, and Janus renders it in place, styled with Obsidian's theme variables. There is no separate app, server or compilation step: saving the widget files is enough.

## Ways to use it

### Inline block

For a one-off panel, write the HTML, CSS and JavaScript in the note:

````markdown
```janus
<div id="app"></div>
<style>
  #app { padding: 12px; }
</style>
<script>
  document.getElementById("app").textContent = `Today: ${janus.dates.today()}`;
</script>
```
````

### Widget prompt

**Janus: copy widget prompt** (also in Settings → Janus) copies a prompt that teaches an AI
model to write Janus widgets. It is generated from the installed API typings and your
settings, so it always matches this version: your Janus folder, write folders and file types,
whether JavaScript and inline blocks are on, and the ids of your installed widgets. Paste it
into any chat, then describe the widget you want.

### OpenUI block (experimental)

Janus renders OpenUI Lang from vault component packs. It ships no built-in components.

A pack lives in `Janus/openui/packs/<id>/`:

```text
pack.json    component names, props, signatures and root
render.js    native renderers
style.css    pack styles
```

`render.js` registers static renderers with `janus.openui.register` and may add a `mount`
function for interactive components. Packs may also declare shared schema `defs` and their
own prompt groups, examples and rules.

The official pack is built and released from the separate
[`janus-openui-pack`](https://github.com/bjornclauw/janus-openui-pack) repository. It provides
native renderers for the full official component set. The OpenUI runtime — state, actions,
queries, streaming and validation — belongs to this plugin; the pack stays renderer-only and
will receive a native `ctx.openui` contract. Copy the pack's `pack.json`, `render.js` and
`style.css` to `Janus/openui/packs/openui-official/`. The pack in
[`examples/openui-test-pack`](examples/openui-test-pack) is a loader fixture and shows both
the static and mount contracts; it is not the normal installed pack. Component names are
globally unique, so install only one of them.

#### Config, context and saving settings

Config lines (the `key: value` lines after a widget id, or after `@config`) are available as `$variables`: `city: Gent` is `$city`. Declare a default in the program (`$city = "Gent"`) and the config overrides it. Only keys that are valid names (letters, digits, underscore) become variables. `$widget` and `$sourcePath` hold the widget id (or `openui`) and the note path. `@Set` changes a variable in memory only. `Mutation("block_set_config", {city: $draft})` saves values into the block's config lines in the note, the same as `janus.block.setConfig` in HTML widgets.

OpenUI blocks support the same optional trailing `@config` as inline blocks and follow
the **Enable inline and OpenUI blocks** setting. Janus watches the packs folder and
reloads changed packs automatically. Use **Janus: copy OpenUI component prompt** to copy a
prompt generated from the installed packs; it lists only components with native renderers.
#### Vault data in OpenUI

`Query(...)` reads the vault and `Mutation(...)` writes to it, through the same API and
policies as HTML/JS widgets (`writeFolders`, write extensions, size limits, delete
confirmation). OpenUI blocks are already behind the **JavaScript** permission.

```
$status = "todo"
tasks = Query("vault_notes", {folder: "Projects", where: {status: $status}, sortBy: "due"}, {rows: [], total: 0})
log = Mutation("vault_append", {path: "Janus/data/log.md", text: "- done\n"})
root = Stack([Table([Col("Note", tasks.rows.name)]), Button("Log", Action([@Run(log)]))])
```

- Reads: `vault_notes` (folder, tag, where, fields, sortBy, order, limit, offset, from/to),
  `vault_files`, `vault_read`, `vault_read_many`, `vault_read_json`, `vault_stat`,
  `vault_exists`, `vault_frontmatter`, `vault_tags`, `vault_aliases`, `vault_headings`,
  `vault_links`, `vault_backlinks`, `vault_today`, `http_request` (GET/HEAD only).
- Writes: `vault_create`, `vault_write`, `vault_append`, `vault_prepend`, `vault_write_json`,
  `vault_update_frontmatter`, `vault_replace`, `vault_toggle_task`, `vault_insert_under_heading`, `vault_create_folder`, `vault_move`, `vault_delete`, `vault_open`.
- Every tool returns an object, so give `Query` defaults the same shape (lists are `{rows, total}`).
- Queries show their defaults first, refetch when `$variables` in their arguments change and
  refresh (debounced) when notes change. `@Run(query)` refetches; `@Run(mutation)` stops the
  rest of the action when the write fails. Tool and policy errors appear in the block header.

See [the OpenUI integration guide](docs/openui-integration-guide.md).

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
```janus
new-note
folder: Notes/Projects
```
````

Optional `<title>`, `<meta name="description">` and `<meta name="icon">` in `index.html` give the picker its title, text and icon.

#### OpenUI widget

A widget can also be an OpenUI program:

```text
Janus/widgets/<id>/
  index.openui   the program
  widget.json    optional: {"title": "...", "description": "...", "icon": "..."}
```

It is used exactly like any named widget: the block names the id and adds `key: value` config. Config lines become `$variables` in the program (see below). OpenUI widgets need **Enable JavaScript**, like OpenUI blocks. If a folder has `index.openui`, it wins over the three-file form.

### Picker

An empty `janus` block lists the available widgets; click a card to fill in the widget id.

## What a block can do

Through the `janus` object passed to every widget:

- **Read the vault** — list notes in a folder (optionally by date range), list any files with size and modified time, read text, read JSON, read up to 200 files in one call, check whether a path exists, inspect a file.
- **Query notes** — `janus.vault.query(folder, {tag, where, sortBy, order, limit, offset, fields, from, to})` filters, sorts and pages notes and returns `{rows, total}`. OpenUI's `vault_notes` tool runs the same code.
- **Live refresh** — `janus.live(fn, {debounce, filter})` runs `fn` now and again (debounced, never overlapping) whenever notes change, and stops when the widget unloads. Re-render from inside `fn`.
- **Write the vault** — create, overwrite, append, prepend, write JSON, create folders, move, delete to the trash. Writes can carry `expectedMtime`, so a widget refuses to overwrite a file that changed underneath it.
- **Frontmatter** — read a note's properties and update or delete individual keys; updates default to the note the widget lives in.
- **Metadata** — tags, aliases, headings, outgoing links and backlinks from Obsidian's metadata cache.
- **Attachments** — a local resource URL for images and PDFs (`janus.vault.getResourcePath`).
- **Safe edits** — `janus.vault.process` for read-modify-write, and `expectedMtime` on `append`/`prepend`.
- **Open notes** — navigate to a note in the same pane or a split.
- **Live updates** — subscribe to vault events (`modify`, `create`, `delete`, `rename`) and metadata changes, optionally filtered by path or folder.
- **Per-widget state** — small in-memory values that survive re-renders and closing/reopening a note while Janus stays loaded. State is scoped by note, block position and identity: widget id for named widgets, block content for inline and OpenUI blocks.
- **Config** - read the `key: value` lines (after the widget id, or after a trailing `@config` line in an inline or OpenUI block) through `janus.context.config`. Config is author-controlled by default; an explicit `janus.block.setConfig` call can update the current block. Janus keeps the widget mounted across that write, updates `janus.context.config` in place and does not run `script.js` again, so open menus and dialogs and in-memory state survive; when the move detaches the host, Janus restores focus, selection and inner scroll unless the user has already moved focus elsewhere. Values are single-line; Janus stores a string with newlines, tabs or surrounding spaces as `@json "..."` and returns the decoded value. A hand-written value without the marker stays literal.
- **Runtime data** — use `janus.state` for temporary UI state and note properties for durable runtime values. A small durable choice may instead live in block config when the widget explicitly updates it. `Janus/data/` is for files a widget creates, such as exports.
- **Loading shell** — a static skeleton appears while widget files and local assets load. Janus measures the rendered widget and reuses that height the next time the block loads, so the note keeps its shape. The skeleton has no animation or delay timer.
- **Theming** — widgets and OpenUI packs render in a Shadow DOM inside the note and use Obsidian's CSS variables, so theme and light/dark changes apply automatically without a re-render.
- **Conveniences** — today's date, a toast notification, a confirm dialog, and `janus.onUnload` for cleaning up timers and listeners.
- **Local assets** — classic `.js` and `.css` files in a widget's own `assets/` folder, loaded with `./assets/...`. Inline blocks may use a vault-relative path. Remote URLs and ES modules are refused.
- **Floating layers** — mark a menu `role="menu"` and a panel `role="dialog"` or `role="alertdialog"`; Janus moves it out of the widget while visible, closes it on outside click, Escape and resize, and returns focus. Menus also close when the note scrolls by default; **Settings → Janus → Floating panels** can turn that off or make dialogs close on scroll too. A `popover` or native `<dialog>` is not portalled; the browser positions it, and Janus only applies the scroll rules. Show and hide with normal `hidden`; handlers keep working.

## Editing support

- A **Live Preview header** on each block: widget/inline/openui label, id, health dot, asset and error badges, and actions — save as widget, show folder, copy source, copy widget id, edit config.
- **Save as widget** turns an inline block into the three-file form, or an OpenUI block into `index.openui` plus `widget.json`, and can replace the block with the widget name and its config.
- A **config editor** where existing keys are locked (values editable, keys not renamed or removed) and new keys can be added.
- Commands to rebuild the current note, save an inline block as a widget, copy the widget prompt, copy the OpenUI prompt, and create the vault folders.
- Janus watches `Janus/widgets` and `Janus/openui/packs`; saving a widget or pack file rerenders open notes after a short debounce.

## Things to know

- Deleting goes to the trash, never permanent.
- Obsidian owns the code-block render lifecycle. A note re-render rebuilds the widget, except when the widget writes its own config with `janus.block.setConfig`: Janus moves the live widget into the re-rendered block and does not re-run `script.js`. The config editor, source edits and writes from elsewhere still rebuild it. Use `janus.onUnload` for cleanup and restore temporary state from `janus.state` and durable state from its source (usually frontmatter, sometimes block config).
- Most durable runtime changes belong in note properties and may trigger a normal note re-render. A small durable choice may live in block config when the widget explicitly updates it. Keep high-frequency/transient UI state in `janus.state`; use `Janus/data/` for files a widget creates, not its settings.
- A block does not re-run when properties are edited in the Properties panel; subscribe to the metadata and modify events if the UI shows frontmatter.
- Inline blocks run as soon as the note is previewed.
- Janus remembers the last measured height of each block for the loading shell, so it can reuse that height after a reload. It does not prevent the old-first/unload-first gap while Obsidian has the old block removed. The first render after a reload uses a small `4rem` minimum; `min-height` in the block config is an optional override for async or unusually tall widgets.

## Storage and settings

User content lives in a visible vault folder, `Janus` by default:

```text
Janus/
  widgets/    named widgets
  data/       files widgets create
```

The root is configurable in **Settings → Janus → Vault folder**, and **Create folders** creates both. The folder can be hidden from the File explorer without affecting links, search or the picker.

The other settings control write folders, writable and readable extensions, maximum write size, delete confirmation, inline and OpenUI blocks, OpenUI component packs, and local assets. Each field shows the effective policy below it and reports invalid values inline. These settings guard actions through the `janus` API only; they are not a sandbox.

## JavaScript permission

Like DataviewJS, running code is a global opt-in. **Settings → Janus → Enable JavaScript** is **off by default** and gates every place Janus runs user code: widget `script.js`, inline `<script>`, and OpenUI component packs (`render.js`).

- **Off:** widgets still render their HTML and CSS, but scripts, `on*` event-handler attributes, `javascript:` URLs, `srcdoc`, `<object>` and `<embed>` are removed, and a notice says what was skipped. OpenUI blocks do not render, and packs are never read or run.
- **On:** code runs with full access to Obsidian (`app`, the network, your vault). Turn it on only if you trust every note and widget in your vault, including synced or shared ones. Enabling asks for confirmation.
- Flipping the setting re-renders open notes straight away.

### Desktop and mobile

Janus runs on desktop and mobile, and so must its widgets. Scripts therefore cannot see Node or Electron: `require`, `process`, `Buffer`, `electron` and `global` are hidden, on desktop too, and `window.parent`, `self` and `globalThis` lead back to the same restricted window. Files outside the vault and shell commands are out of scope for Janus. A script that tries gets an error that says so.

- `janus.platform` is `"desktop"` or `"mobile"`, for widgets that adapt their layout.
- `janus.requestUrl(url | { url, method, headers, body, contentType })` makes an HTTP(S) request through Obsidian. It is not limited by CORS and works on mobile. It returns `{ status, headers, text, json }`, where `json` is the parsed body or `null`, and refuses responses over 5 MB.
- Hiding these names keeps widgets portable; it is not a security boundary. Use the JavaScript permission for trust.
- Right-click and double-click do not exist on touch screens, so give widgets a visible button for anything important.

Network use: Janus makes no network requests of its own. Widget code you enable can. OpenUI links open in your browser only after you confirm.

## What it deliberately does not do

- It is **not a sandbox**: widget code can use `app`, the network and your vault directly.
- No iframe, `postMessage`, build tooling, framework, remote assets or DataviewJS.
- No built-in charting or UI toolkit; widgets use normal web APIs and Obsidian's theme variables.
- Reading view and PDF show widget content without the editing header. An empty block's picker is left out, and controls marked `class="janus-no-print"` are left out of print and PDF export.

## Disclosures

- **Code execution.** Janus runs the widget scripts and OpenUI packs that you keep in your own vault, using `new Function`. This is off until you turn on the JavaScript permission. Nothing is downloaded or updated at run time, and remote scripts are not supported. The code is not sandboxed, so only enable it for vaults and widgets you trust.
- **Network use.** Janus itself makes no network requests. A widget or OpenUI program that you (or a model you asked) wrote can: through `janus.requestUrl`, `fetch`, the OpenUI `http_request` tool, or remote images in OpenUI. Nothing is contacted unless such a program runs.
- **Files.** Janus reads and writes only inside your vault, and writes only in the write folders you allow. It does not access files outside the vault or run shell commands.
- **Privacy and money.** No telemetry, no ads, no account and no payment. Free, MIT licensed and open source.
- **Review.** Obsidian's automated review reports the `Function` constructor. It is used only for the code described above.

## Installation

### Beta testing with BRAT

Install the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin, choose **Add beta plugin**, and enter `bjornclauw/obsidian-janus`. BRAT installs the latest release and keeps it updated. Janus is not in the community plugin directory yet.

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

### Developing

- `npm run dev` — esbuild in watch mode, writes `main.js`.
- `npm run build` — typecheck + production build.
- `npm run typecheck` — TypeScript checking only.
- `npm test` — build, then the Node tests.

`@openuidev/lang-core` runs an installation telemetry script during `npm install`; set
`OPENUI_TELEMETRY_DISABLED=1` (or `DO_NOT_TRACK=1`) before installing to opt out. The
bundled plugin does not send telemetry at runtime.

During development you can use this repo as the plugin folder: clone or symlink it to `YourVault/.obsidian/plugins/janus/`.

## Documentation

- New users: this README.
- Widget authors and the full API: [Janus catalogue: widget guide](https://github.com/bjornclauw/janus-catalog/blob/main/docs/widget-api.md). New to widgets: [start here](https://github.com/bjornclauw/janus-catalog/blob/main/docs/start-here.md).
- TypeScript definitions for widget code: [`types/janus-widgets.d.ts`](types/janus-widgets.d.ts). The widget API is version **1**; see [`api.json`](api.json).
- Agents that support skills: [janus-quickstart](https://github.com/bjornclauw/janus-catalog/tree/main/skills/janus-quickstart) for the one-page essentials, and [janus-widgets](https://github.com/bjornclauw/janus-catalog/tree/main/skills/janus-widgets) for the full API reference.
- Local models: [janus-local-models](https://github.com/bjornclauw/janus-catalog/tree/main/skills/janus-local-models).

## Publishing

- `manifest.json` is in the repo root; `main.js` is the build artifact.
- `versions.json` maps each plugin version to the minimum Obsidian version.
- Run `npm run check:release`. It checks that `manifest.json`, `package.json`, `api.json` and `versions.json` agree. The release workflow runs it against the tag and refuses a tag that differs from the version or starts with `v`.
- Create a GitHub release with a tag equal to the version (without `v`) and add `manifest.json`, `main.js` and `styles.css` as assets. Pushing the tag makes the workflow build, test and create a draft release with those files.
- Then submit a PR to `obsidianmd/obsidian-releases`.
