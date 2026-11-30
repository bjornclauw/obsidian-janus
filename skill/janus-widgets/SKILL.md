---
name: janus-widgets
description: Build or change Janus widgets and inline UI blocks in an Obsidian vault using the vault's ui API. Use when the user asks for a widget, panel, dashboard, chart, form, or inline UI in an Obsidian note.
---

# Build Janus widgets

Janus renders plain HTML, CSS and JavaScript inside Obsidian notes. There is no build step. A widget is either a named three-file widget or an inline block in a note.

This skill contains the complete reference. For the short version — valid blocks, config and print rules only — use the `janus-quickstart` skill. The Janus plugin must be installed in Obsidian for a `ui` block to render. Paths below use the default vault root `Janus`; if the user configured a different root, substitute it.

## Before writing code

1. Find the vault root: the folder that contains `.obsidian`.
2. Confirm the Janus plugin is enabled. The skill cannot install the plugin.
3. Read `references/overview.md` and `references/api.md`. Use the exact methods, options and error codes the reference documents; do not invent API.
4. Find the configured Janus vault root. The default is `Janus`; existing `_UI` vaults are detected and keep working. Read **Settings → Janus → Vault folder** or `.obsidian/plugins/janus/data.json` when it differs. A named widget must live under `<root>/widgets/<id>/` in the vault to appear in the picker.
5. Choose the shape:
   - One-off UI used in one note: an inline `@inline` block.
   - Reused, configurable or picker-visible UI: `<root>/widgets/<id>/` with `index.html`, `style.css` and `script.js`. Create the widgets folder if it does not exist.

## Write the widget

### Named widget

```text
Janus/widgets/<id>/
  index.html    markup and picker metadata
  style.css     widget CSS
  script.js     widget JavaScript
```

- The id starts with a letter or digit, then letters, digits, `_` or `-`, up to 48 characters.
- `index.html` holds the markup and optionally `<title>`, `<meta name="description">` and `<meta name="icon">` for the picker. Inline `<script>` and `<style>` content in `index.html` is ignored; use `script.js` and `style.css`.
- `script.js` runs with `ui`, `root`, `host`, `document` and `window` in scope. `root` is the widget ShadowRoot.
- Use `ui.context.config` for `key: value` lines. Write config with `ui.block.setConfig(patch)`; `null` removes a key. Existing config keys are the widget's contract; do not rename or remove them from a value editor.
- Add `chrome: none` to the block config when the widget must start at the top edge without the Live Preview header.

### Inline block

````markdown
```ui
@inline
<div id="app"></div>
<style>
#app { padding: 12px; border: 1px solid var(--background-modifier-border); border-radius: 8px; }
</style>
<script>
document.getElementById("app").textContent = `Today: ${ui.dates.today()}`;
</script>
```
````

- `@inline` must be the first line. Without it, the block is treated as a widget id.
- The content is one HTML document or fragment with embedded styles and scripts. Local classic assets are allowed.
- Add `@config` on its own line after the content, followed by `key: value` lines, when the block needs configuration.

## Rules

- Use Obsidian theme variables: `--background-primary`, `--background-secondary`, `--background-modifier-border`, `--text-normal`, `--text-muted`, `--text-accent`, `--interactive-accent`, `--text-on-accent`, `--color-green`, `--color-red`, `--color-orange`. Do not hard-code hex colours.
- The widget lives in a Shadow DOM. `html`, `body` and `:host` work; `:root` does not. Do not use `position: fixed`.
- Use only vault-local classic `.js` and `.css` files from `Janus/lib/` or another vault path. Remote URLs and ES modules are rejected.
- Use `ui.state` for temporary UI state that should survive a re-render, and files or `Janus/data/*.json` for persistent data.
- Clear timers, listeners and request controllers with `ui.onUnload`.
- Writing to the note that contains the widget causes a re-render. Do not write again on every `modify` event; debounce or compare values first. A write through `ui.block.setConfig` is the exception: Janus keeps the widget mounted and updates `ui.context.config` in place.
- Widgets run with full Obsidian and Electron privileges. The Shadow DOM is not a security boundary. Only run code the user trusts.
- Do not add a build step, framework, iframe, `postMessage` or remote dependency.

## Verify

- Render the block in Live Preview and check the developer console for errors.
- Check reading view and PDF export: the widget content should appear without the Janus header or buttons.
- Check light and dark themes and a narrow note width.
- For a named widget, confirm the picker shows the title, description and icon, and that all three files exist.
- If the block has config, open **More actions → Edit config**, confirm the values, and check that existing keys are read-only.
- Report the created files or block, and tell the user how to reload the note if needed.

## References

- `references/overview.md` — block types, file layout, config, header, picker, assets and settings.
- `references/api.md` — every `ui` namespace, method, option and return shape.
- `references/lifecycle.md` — script parameters, scoped DOM, re-renders, state and cleanup.
- `references/styling.md` — Shadow DOM, theme variables, layout and accessibility.
- `references/security.md` — privileges, API guardrails and trust.
- `references/errors.md` — error codes and recovery.
- `references/patterns.md` — common tasks such as date ranges, capture, safe writes and live refresh.
- `references/troubleshooting.md` — common failures and fixes.
