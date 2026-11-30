---
title: Glossary
summary: Agreed project terms for the Janus plugin.
---

# Glossary

Project-specific terms. Add a term here when its meaning is agreed; do not rename established terms silently.

## Janus

The plugin itself (manifest id `janus`). Chosen 2026-11-11; replaces the earlier working name "UI Bridge". See `docs/decisions/2026-11-11-plugin-renamed-janus.md`.

## Vault root

The visible vault folder that holds Janus user content: `<root>/widgets`, `<root>/lib` and `<root>/data`. Default `Janus`, configurable in **Settings → Janus → Vault folder**. `_UI` is the legacy root, detected for existing vaults. See `docs/decisions/2026-11-29-janus-vault-root.md`.

## Widget

A self-contained piece of HTML, CSS and JavaScript in `<vault root>/widgets/<id>/` (`index.html`, `style.css`, `script.js`) that Janus loads from the vault and renders inside a note. No build step, no framework.

## Inline block

A `ui` code block whose content is HTML, CSS and JavaScript rendered directly by Janus instead of naming a widget. Detected by an `@inline` first line (case-insensitive). It uses the same Shadow DOM, `ui` API and trust model as a widget, has no `key: value` configuration, and can be saved as a widget.

## Local asset

A `.js` or `.css` file in the vault loaded by an inline block or widget through `script src` or `link rel="stylesheet"`. Assets are vault-local and classic scripts only; remote URLs and ES modules are not local assets.

## ui code block

A fenced ` ```ui ` code block in a note that names a widget and passes optional `key: value` configuration lines to it. An empty block shows the picker.

## Picker

The card grid an empty `ui` code block renders, listing available widgets read from `<vault root>/widgets` (via `<title>` and `<meta name="description">`/`<meta name="icon">`).

## Print-safe controls

Elements inside a widget with `class="janus-no-print"`. Janus hides them in print and PDF export; the rest of the widget prints. See `docs/decisions/2026-11-30-print-safe-controls.md`.

## Loading shell

The static skeleton Janus mounts in a block while it reads widget files and local assets. Janus measures the rendered widget and reuses that height for the next shell; `min-height` in the block config is an optional override. The shell is replaced when the widget mounts and is hidden in print.

## Shadow DOM

The per-widget DOM/CSS isolation Janus renders widgets in. It scopes CSS and DOM, not JavaScript — it is not a security boundary.
