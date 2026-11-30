# Janus overview

Janus is an Obsidian plugin that renders `ui` code blocks as HTML/CSS/JavaScript widgets. There is no iframe, no `postMessage`, no build step and no framework. Each widget renders inside its own Shadow DOM in the note.

The Shadow DOM isolates CSS and DOM, not JavaScript. Widget code runs with full Obsidian/Electron privileges, like DataviewJS. See [security.md](security.md).

## Install check

Janus is installed like any Obsidian plugin: enable it from **Settings → Community plugins**, or copy `main.js`, `manifest.json` and `styles.css` into `.obsidian/plugins/janus/` and reload Obsidian. The skill cannot install the plugin.

- Janus must be enabled in **Settings → Community plugins**.
- The widget API is version **1**; the public signatures are in `types/janus-widgets.d.ts`.
- Named widgets live under the configured **Vault folder**, default `Janus`: `Janus/widgets/<id>/`.
- A named widget should keep its own assets in `./assets/` so the folder is portable.
- Shared classic `.js` and `.css` files used by several widgets usually live in `Janus/lib/`.
- Most durable runtime settings belong in note properties. A small durable choice can live in block config when the widget explicitly updates it. Files a widget creates, such as exports, can live in `Janus/data/`.
- Inline blocks live directly in a note and need no widgets folder.

If the plugin is missing, stop and tell the user to install Janus before testing. If the widgets folder is missing, create it when the user wants a named widget. Existing `_UI/widgets` vaults are detected as a legacy root; the **Vault folder** setting can be changed in **Settings → Janus**. The user can also hide the configured vault folder from the File explorer in settings; the paths and the picker still work.

## Block types

A `ui` code block is classified only by its first line:

| Block | First line | Meaning |
| --- | --- | --- |
| Picker | empty | Shows the installed widgets. |
| Inline | `@inline` | Renders the HTML/CSS/JavaScript in the block. |
| Named widget | a widget id | Loads `<root>/widgets/<id>/` (default `Janus/widgets`). |

The block is not guessed from its content. HTML without `@inline` is an error with an **Add `@inline`** action.

## Named widget files

```text
<root>/widgets/<id>/
  index.html    markup and picker metadata
  style.css     widget CSS
  script.js     widget JavaScript
```

The default root is `Janus`. All examples in this reference use `Janus`; substitute the configured root when it differs.

- `<id>` starts with a letter or digit, then letters, digits, `_` or `-`, up to 48 characters.
- `index.html` holds the `<body>` markup. It may also contain `<title>`, `<meta name="description">` and `<meta name="icon">` for the picker.
- Inline `<script>` and `<style>` content in `index.html` is ignored. Put logic in `script.js` and CSS in `style.css`.
- `index.html` may load local `script src` and stylesheet links before `script.js`.
- `script.js` runs with `ui`, `root`, `host`, `document` and `window` in scope.
- `root` is the widget ShadowRoot; `host` is the element in the note.

The plugin:

1. reads the three files;
2. creates a host element with a Shadow DOM;
3. injects `style.css`;
4. puts the `<body>` content into the Shadow DOM;
5. runs `script.js` with the five values above.

`document` and `window` are scoped proxies. `document.getElementById()` searches inside the widget, and `document.body` is the widget body. See [lifecycle.md](lifecycle.md).

## Use a widget in a note

````markdown
```ui
<widget-id>
```
````

Configuration lines follow the widget id:

````markdown
```ui
<widget-id>
key: value
color: blue
count: 3
enabled: true
```
````

Values become booleans for `true`/`false`, numbers for numeric text, and strings otherwise. The widget reads them as `ui.context.config`. Do not add a `height`; widgets grow with the note.

## Inline blocks

````markdown
```ui
@inline
<div id="app">Loading…</div>
<style>
#app { padding: 12px; border: 1px solid var(--background-modifier-border); }
</style>
<script>
document.getElementById("app").textContent = `Today: ${ui.dates.today()}`;
</script>
```
````

- `@inline` is case-insensitive and must be the first line.
- The content is one HTML document or fragment.
- Every `<style>` is extracted into the Shadow DOM CSS. Scripts are removed from the markup and run in order with the same five parameters.
- Inline blocks use the same mounting, scoping, events, state and unload behavior as named widgets.
- `ui.context.widget` is `"inline"`.
- `ui.context.config` is `{}` unless the block has an `@config` section.

Add a trailing `@config` section only when the inline script reads author-controlled options from `ui.context.config`. `ui.block.setConfig` can update a block key-value and follows the normal note render lifecycle. Store temporary UI state in `ui.state` and durable runtime values in note properties unless a small durable choice is intentionally represented in block config.

If the code contains triple backticks, use four or more backticks around the outer `ui` fence.

## Picker metadata

An empty `ui` block shows the picker. It reads optional metadata from `index.html`:

```html
<title>My widget</title>
<meta name="description" content="What the widget does.">
<meta name="icon" content="🧩">
```

Without them, the picker falls back to the folder name and the first letter of the title. There is no live preview.

## Save as widget

An inline block has a **Save as widget** action in its Live Preview header and a command palette action, **Janus: save inline block as widget**. The modal asks for the widget id, title, description and icon and can replace the block with the new widget name.

Saving writes `Janus/widgets/<id>/index.html`, `style.css` and `script.js`. An `@config` section is copied into the replacement widget block. Local asset links stay in `index.html`; inline scripts move to `script.js`.

## Block header and config editor

In Live Preview, a rendered block has a 30px header. It shows a status dot, a kind label (`widget` or `inline`), a divider, then the widget id or `block`, plus asset and error badges. The right end is reserved for Obsidian's `</>` button.

Actions:

- **Save as widget** for inline blocks.
- **Show widget folder** for named widgets.
- **More actions**: **Copy source** for every block; **Copy widget id** for named widgets; **Edit config** where the block has config.

The header fades in with `</>` on hover, stays visible while focused or while the menu is open, and is always visible on touch. It exists only in Live Preview; reading view and PDF show the widget alone.

The config editor edits values. Existing keys are fixed by the widget and cannot be renamed or removed there; add an optional field or edit the block source for schema changes. If the block has no config lines, the editor says so. Widget-owned state is not shown.

Add `chrome: none` to a named widget block or an inline `@config` to skip the header and start at the top edge. The `</>` button may overlap the top-right in that case; inline blocks without a header keep the save command.

## Local assets

Widgets and inline blocks may load vault-local classic `.js` and `.css` files:

```html
<!-- Named widget: relative to its own folder -->
<script src="./assets/library.js"></script>
<link rel="stylesheet" href="./assets/shared.css">

<!-- Shared vault library -->
<script src="Janus/lib/library.js"></script>
```

- Named widgets can use `./` paths relative to their folder; this keeps the widget portable across roots and renames.
- Other paths are vault-relative and normalized. `Janus/lib/` is the convention for a library shared by several widgets.
- Hidden folders, `..`, absolute paths, remote URLs and non-`.js`/`.css` files are rejected.
- Inline blocks use vault-relative asset paths; they do not use `./` widget-relative paths.
- Classic scripts only. `<script type="module">` and ES modules are rejected.
- Inline `<script>` content in a widget `index.html` is ignored; only local `script src` files load there, before `script.js`.
- Inline scripts and local scripts run in document order. A local stylesheet from `index.html` loads before `style.css`.
- `@config` values are data, not asset declarations.
- The **Allow local assets** setting can disable local files for widgets and inline blocks.

## Settings

**Settings → Janus** controls:

- **Write folders** — empty means the whole vault, except hidden folders.
- **Writable extensions** — default text and data formats.
- **Max. write size** — 1–10240 KB per write action, default 512 KB.
- **Confirm delete** — default on.
- **Readable extensions** — default includes `md`, `json`, `csv`, `js` and `html`.
- **Enable inline blocks** — default on.
- **Allow local assets** — default on.
- **Reset to defaults**.

These settings restrict the `ui` API only. They are not a sandbox. See [security.md](security.md).

## Reading view and PDF

Reading view and PDF export show widget content without the Janus header, save icon or edit button. Nothing Janus adds in Live Preview is printed, and an empty block's picker is left out. Content in an element with `class="janus-no-print"` is also hidden in print and PDF export; use it for buttons, toolbars and other controls that should not print.

## Next

- [api.md](api.md) — every `ui` method.
- [lifecycle.md](lifecycle.md) — script scope, re-renders and cleanup.
- [styling.md](styling.md) — Shadow DOM, theme variables and layout.
- [errors.md](errors.md) — error codes.
- [patterns.md](patterns.md) — common tasks.
- [troubleshooting.md](troubleshooting.md) — failures and fixes.
