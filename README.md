# Obsidian Janus

Janus renders a `janus` code block as a live widget inside the note. A widget is HTML, CSS and JavaScript, or an OpenUI program, shown in a Shadow DOM and styled with Obsidian's theme. There is no iframe, server or build step. It replaces DataviewJS and note-widget plugins, and works on desktop and mobile.

> **Warning:** widget code runs with full access to Obsidian (`app`, the network and your vault), like DataviewJS. The Shadow DOM isolates CSS and DOM, not JavaScript. Only run code you trust. Running code is off until you enable it (see [JavaScript permission](#javascript-permission)).

## Block types

Janus picks the type from the first line of the block. You can add `@inline` or `@openui` as the first line to force a type.

| First line | Type |
| --- | --- |
| An HTML tag (`<div>`, `<style>`, ...) | Inline block |
| An assignment (`root = ...`, `$x = ...`) | OpenUI block |
| A widget id | Named widget |
| Nothing | Picker: lists your widgets, click one to insert it |

Bare CSS, bare JavaScript and prose are not detected. Start those blocks with `@inline`.

### Inline block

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

### Named widget

Three files in the vault:

```text
Janus/widgets/<id>/
  index.html
  style.css
  script.js
```

A block names the widget and passes optional `key: value` config:

````markdown
```janus
new-note
folder: Notes/Projects
```
````

`<title>`, `<meta name="description">` and `<meta name="icon">` in `index.html` set the picker's title, text and icon.

### OpenUI block and widget

OpenUI Lang programs render with component packs from the vault. Janus ships no components. Mark a block `@openui`, or start it with an assignment.

An OpenUI widget is a folder with a program and optional metadata:

```text
Janus/widgets/<id>/
  index.openui
  widget.json    {"title": "...", "description": "...", "icon": "..."}
```

It is used like any named widget. If a folder has `index.openui`, it wins over the three-file form.

**Packs.** A pack lives in `Janus/openui/packs/<id>/`:

```text
pack.json    component names, props, signatures, root
render.js    native renderers
style.css
```

`render.js` registers renderers with `janus.openui.register` and may add `mount` for interactive components. The official pack is built in [`janus-openui-pack`](https://github.com/bjornclauw/janus-openui-pack): copy its three files to `Janus/openui/packs/openui-official/`. [`examples/openui-test-pack`](examples/openui-test-pack) is a loader fixture. Component names are global, so install one pack. Janus reloads changed packs automatically.

**Prompts.** **Janus: copy OpenUI component prompt** copies a prompt generated from the installed packs. See the [integration guide](docs/openui-integration-guide.md).

**Config and context.** Config lines become `$variables`: `city: Gent` is `$city`. A default declared in the program (`$city = "Gent"`) is overridden by config. Only keys made of letters, digits and underscores become variables. `$widget` holds the widget id (or `openui`) and `$sourcePath` the note path.

- `@Set` changes a variable in memory only.
- `Mutation("block_set_config", {city: $draft})` saves values into the block's config lines in the note, like `janus.block.setConfig` in HTML widgets.

**Vault data.** `Query(...)` reads and `Mutation(...)` writes, through the same API and policies as HTML widgets.

```
$status = "todo"
tasks = Query("vault_notes", {folder: "Projects", where: {status: $status}, sortBy: "due"}, {rows: [], total: 0})
log = Mutation("vault_append", {path: "Janus/data/log.md", text: "- done\n"})
root = Stack([Table([Col("Note", tasks.rows.name)]), Button("Log", Action([@Run(log)]))])
```

- Reads: `vault_notes`, `vault_files`, `vault_read`, `vault_read_many`, `vault_read_json`, `vault_stat`, `vault_exists`, `vault_frontmatter`, `vault_tags`, `vault_aliases`, `vault_headings`, `vault_links`, `vault_backlinks`, `vault_today`, `http_request` (GET and HEAD).
- Writes: `vault_create`, `vault_write`, `vault_append`, `vault_prepend`, `vault_replace`, `vault_toggle_task`, `vault_insert_under_heading`, `vault_write_json`, `vault_update_frontmatter`, `vault_create_folder`, `vault_move`, `vault_delete`, `vault_open`, `block_set_config`.
- Every tool returns an object, so give `Query` defaults the same shape. Lists are `{rows, total}`.
- A query shows its defaults first, refetches when `$variables` in its arguments change, and refreshes (debounced) when notes change.
- `@Run(query)` refetches. `@Run(mutation)` stops the rest of the action if the write fails. Errors appear in the block header.

## Widget API

Every widget gets a `janus` object. Types: [`types/janus-widgets.d.ts`](types/janus-widgets.d.ts). The API is version **1** ([`api.json`](api.json)).

- **Read:** list notes (optionally by date range), list files, read text or JSON, read up to 200 files at once, check paths, stat files.
- **Query:** `janus.vault.query(folder, {tag, where, sortBy, order, limit, offset, fields, from, to})` returns `{rows, total}`. OpenUI's `vault_notes` uses the same code.
- **Live refresh:** `janus.live(fn, {debounce, filter})` runs `fn` now and again when notes change (debounced, never overlapping). It stops on unload.
- **Write:** create, overwrite, append, prepend, write JSON, create folders, move, delete to trash. `expectedMtime` makes a write fail if the file changed. `janus.vault.process` does read-modify-write.
- **Frontmatter:** read properties, update or delete single keys. Nested objects keep their structure.
- **Metadata:** tags, aliases, headings, links and backlinks.
- **Attachments:** `janus.vault.getResourcePath` for images and PDFs.
- **Navigation:** open a note in the same pane or a split.
- **Events:** subscribe to `modify`, `create`, `delete`, `rename` and metadata changes, optionally filtered by path or folder.
- **State:** `janus.state` holds small in-memory values that survive re-renders and reopening a note while Janus stays loaded. Scope: note, block position, and widget id (named widgets) or block content (inline and OpenUI).
- **Config:** read `key: value` lines through `janus.context.config`. `janus.block.setConfig` writes them back. See [Config](#config).
- **Helpers:** today's date, toast, confirm dialog, `janus.onUnload` for cleanup, `janus.platform`, `janus.requestUrl`.
- **Local assets:** classic `.js` and `.css` files in the widget's `assets/` folder, loaded with `./assets/...`. Inline blocks may use vault-relative paths. Remote URLs and ES modules are refused.
- **Floating layers:** mark a menu `role="menu"` and a panel `role="dialog"` or `role="alertdialog"`. Janus moves it out of the widget while visible, closes it on outside click, Escape and resize, and returns focus. Menus also close on note scroll; change this under **Settings → Janus → Floating panels**. Native `popover` and `<dialog>` are not moved.
- **Theming:** widgets use Obsidian's CSS variables, so theme and light/dark changes apply without a re-render.

### Config

Config lines come after the widget id, or after a trailing `@config` line in an inline or OpenUI block. They are author-controlled unless a widget calls `janus.block.setConfig`.

- That write keeps the widget mounted. `janus.context.config` updates in place, `script.js` does not re-run, and open menus, dialogs, state, focus, selection and scroll survive.
- Values are single-line. A string with newlines, tabs or surrounding spaces is stored as `@json "..."` and decoded on read. A hand-written value without the marker stays literal.
- Use `janus.state` for temporary UI state and note properties for durable values. A small durable choice can live in config. `Janus/data/` is for files a widget creates, not for settings.

## Editing

- **Block header** in Live Preview: type label, id, health dot, asset and error badges, and actions: save as widget, show folder, copy source, copy widget id, edit config.
- **Save as widget** turns an inline block into the three-file form, or an OpenUI block into `index.openui` and `widget.json`. It can replace the block with the widget name and its config.
- **Config editor:** edit values and add keys. Existing keys cannot be renamed or removed.
- **Commands:** reload the current note, save a block as a widget, install a widget, copy the widget prompt, copy the OpenUI prompt, create the vault folders.
- Janus watches `Janus/widgets` and `Janus/openui/packs` and re-renders open notes when files change.

### Install a widget

**Janus: install widget** (also in Settings) opens a box where you paste a widget bundle: one block of JSON that the [catalogue](https://bjornclauw.github.io/janus-catalog/) gives you with **Copy for Janus**. Janus checks it and shows the id, version, files, size and whether it runs code. **Install** then writes the files to `Janus/widgets/<id>/`.

- Nothing is downloaded. You copy the bundle yourself, from a source you chose.
- An existing widget is replaced only if you switch on **Replace existing widget**. The old folder goes to the trash.
- Only `index.html`, `style.css`, `script.js`, `index.openui`, `widget.json` and `assets/*.js|css` are accepted. Bundles over 400 KB are refused.
- A widget that runs code stays inert until **Enable JavaScript** is on.

Bundle format: `{"janusWidget": 1, "id": "...", "version": "...", "files": {"index.html": "..."}}`.

### Widget prompt

**Janus: copy widget prompt** (also in Settings) copies a prompt that teaches an AI model to write Janus widgets. It is generated from the installed typings and your settings (vault folder, write folders, file types, JavaScript and inline settings, installed widget ids), so it matches this version. Paste it into a chat and describe the widget you want.

## Behavior

- Deleting always goes to the trash.
- Obsidian owns the code-block lifecycle: re-rendering a note rebuilds its widgets. The exception is a widget's own `janus.block.setConfig` write: Janus moves the live widget into the new block. The config editor, source edits and outside writes still rebuild it. Clean up with `janus.onUnload` and restore state from `janus.state` or its durable source.
- Editing properties in the Properties panel does not re-run a block. Subscribe to metadata and modify events if the UI shows frontmatter.
- Inline blocks run as soon as the note is previewed.
- A static skeleton shows while widget files load. Janus remembers each block's last measured height and reuses it on reload. The first render uses a `4rem` minimum. `min-height` in the block config overrides it for tall or async widgets.
- Reading view and PDF show widget content without the header. An empty block's picker is left out. Controls with `class="janus-no-print"` are left out of print and PDF.

## Settings and storage

Content lives in a visible vault folder (default `Janus`, configurable under **Settings → Janus → Vault folder**):

```text
Janus/
  widgets/    named widgets
  data/       files widgets create
```

**Create folders** creates both. The folder can be hidden from the File explorer without affecting links, search or the picker.

Other settings: write folders, writable and readable extensions, maximum write size, delete confirmation, inline and OpenUI blocks, OpenUI packs, local assets. Each shows its effective policy and reports invalid values. They guard the `janus` API only. They are not a sandbox.

## JavaScript permission

**Settings → Janus → Enable JavaScript** is **off by default**. It gates widget `script.js`, inline `<script>`, OpenUI blocks and widgets, and OpenUI packs (`render.js`).

- **Off:** widgets render HTML and CSS only. Scripts, `on*` attributes, `javascript:` URLs, `srcdoc`, `<object>` and `<embed>` are removed, and a notice says so. OpenUI blocks do not render. Packs are never read.
- **On:** code runs with full access to Obsidian. Enabling asks for confirmation. Open notes re-render immediately.

### Widget approval

With JavaScript on, a named widget that has code does not run at first. Its body shows what a scan of the code found: reading, writing, deleting or moving files, network hosts, raw `app` or `require` access, `eval`. Choose **Allow and run** or **Don't run**. You are asked again when the widget's code changes. Inline blocks are not asked yet.

This is a read of the source, not a sandbox: code that builds calls at runtime is flagged but cannot be fully checked. Turn it off with **Review widgets before they run**, or clear approvals with **Reset widget approvals**.

### Manage and update widgets

Command **Manage widgets** (or **Settings → Janus → Manage widgets**) lists every installed widget with its approval status and what its code does. Per widget:

- **Approve** or **Revoke** the approval without rendering the widget.
- **Edit** opens the main file (`index.html` or `index.openui`).
- **Update** takes a pasted newer bundle and shows the file diff and the change in access before writing. Changed files are modified, new files created, files the bundle dropped go to the trash, and files Janus does not manage are left alone. Changed code asks for approval again.
- **Copy bundle** puts the widget on the clipboard as one text, ready to paste into the catalogue's submission form or into **Install widget** on another vault.
- **Delete** moves the widget folder to the trash.

Pasting a bundle for a widget you already have in **Install widget** is shown as the same update.

### Desktop and mobile

Scripts cannot see Node or Electron: `require`, `process`, `Buffer`, `electron` and `global` are hidden, also on desktop. `window.parent`, `self` and `globalThis` lead back to the same restricted window. Hiding these names keeps widgets portable; it is not a security boundary.

- `janus.platform` is `"desktop"` or `"mobile"`.
- `janus.requestUrl(url | {url, method, headers, body, contentType})` makes an HTTP(S) request through Obsidian. CORS does not apply, and it works on mobile. It returns `{status, headers, text, json}` (`json` is `null` if the body is not JSON) and refuses responses over 5 MB.
- Touch screens have no right-click or double-click, so give important actions a visible button.

## Not included

- No sandbox, iframe, `postMessage`, build tooling, framework, remote assets or DataviewJS.
- No built-in charts or UI toolkit. Use web APIs and Obsidian's theme variables.

## Disclosures

- **Installing widgets:** Janus never fetches widgets or updates them. **Install widget** only writes a bundle you pasted, after showing you what it contains.
- **Code execution:** Janus runs widget scripts and OpenUI packs from your vault with `new Function`, only after you enable JavaScript. Nothing is downloaded or updated at run time. The code is not sandboxed. Obsidian's automated review reports `Function`; this is the only use.
- **Network:** Janus makes no requests of its own. Code you run can, through `janus.requestUrl`, `fetch`, the OpenUI `http_request` tool, or remote images in OpenUI. OpenUI links open in your browser only after you confirm.
- **Files:** Janus reads and writes only inside your vault, and writes only to the folders you allow. It runs no shell commands.
- **Privacy:** no telemetry, ads, account or payment. Free, MIT licensed, open source.

## Installation

**BRAT:** install [BRAT](https://github.com/TfTHacker/obsidian42-brat), choose **Add beta plugin**, and enter `bjornclauw/obsidian-janus`. BRAT installs the latest release and updates it. Janus is not in the community plugin directory yet.

**Manual:**

1. Download `main.js`, `manifest.json` and `styles.css` from a release, or build them (`npm install`, `npm run build`).
2. Copy them to `YourVault/.obsidian/plugins/janus/`.
3. In **Settings → Community plugins**, turn restricted mode off, reload plugins, and enable **Janus**.
4. Open **Settings → Janus** and click **Create folders**.

## Development

- `npm run dev`: esbuild watch, writes `main.js`.
- `npm run build`: typecheck and production build.
- `npm run typecheck`: types only.
- `npm run lint`: lint.
- `npm test`: build, then Node tests.

You can clone or symlink the repo to `YourVault/.obsidian/plugins/janus/`. `@openuidev/lang-core` runs an install-time telemetry script. Set `OPENUI_TELEMETRY_DISABLED=1` (or `DO_NOT_TRACK=1`) before `npm install` to opt out. The plugin sends no telemetry at runtime.

## Documentation

- Widget guide and examples: [Janus catalogue](https://github.com/bjornclauw/janus-catalog/blob/main/docs/widget-api.md); beginners: [start here](https://github.com/bjornclauw/janus-catalog/blob/main/docs/start-here.md).
- Agent skills: [janus-quickstart](https://github.com/bjornclauw/janus-catalog/tree/main/skills/janus-quickstart), [janus-widgets](https://github.com/bjornclauw/janus-catalog/tree/main/skills/janus-widgets), [janus-local-models](https://github.com/bjornclauw/janus-catalog/tree/main/skills/janus-local-models).
- OpenUI: [integration guide](docs/openui-integration-guide.md), [runtime contract](docs/openui-runtime-contract.md).

## Releasing

1. Update `manifest.json`, `package.json`, `api.json` and `versions.json` to the same version. Run `npm run check:release`.
2. Push a tag equal to the version, without `v`. The workflow checks the tag, builds, tests, and creates a draft release with `main.js`, `manifest.json` and `styles.css`.
3. Publish the draft. For the community directory, open a PR to `obsidianmd/obsidian-releases`.
