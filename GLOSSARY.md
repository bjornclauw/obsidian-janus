---
title: Glossary
summary: Agreed project terms for the Janus plugin.
---

# Glossary

Project-specific terms. Add a term here when its meaning is agreed; do not rename established terms silently.

## Janus

The plugin itself (manifest id `janus`). Chosen 2026-11-11; replaces the earlier working name "UI Bridge". See `docs/decisions/2026-11-11-plugin-renamed-janus.md`.

## Vault root

The visible vault folder that holds Janus user content: `<root>/widgets` and `<root>/data`. Default `Janus`, configurable in **Settings → Janus → Vault folder**. See `docs/decisions/2026-11-29-janus-vault-root.md`.

## Widget

A named, reusable piece of UI in `<vault root>/widgets/<id>/` that a `janus` block names. Either three files (`index.html`, `style.css`, `script.js`) or an OpenUI program (`index.openui`, optional `widget.json`). No build step, no framework.

## Inline block

A `janus` block that holds HTML, CSS and JavaScript itself instead of naming a widget. Detected from a leading HTML tag, or forced with an `@inline` first line. It has the same Shadow DOM, `janus` API and trust model as a widget, accepts a trailing `@config`, and can be saved as a widget.

## OpenUI block

A `janus` block that holds an OpenUI Lang program. Detected from a leading assignment (`root = ...`, `$x = ...`), or forced with `@openui`. Rendered with vault component packs. Needs Enable JavaScript.

## Local asset

A `.js` or `.css` file in the vault loaded by an inline block or widget through `script src` or `link rel="stylesheet"`. Assets are vault-local and classic scripts only; remote URLs and ES modules are not local assets.

## janus code block

A fenced ` ```janus ` code block in a note. It is an inline block, an OpenUI block, or a named widget with optional `key: value` config lines. An empty block shows the picker.

## Picker

The card grid an empty `janus` code block renders, listing widgets read from `<vault root>/widgets`. Metadata comes from `<title>` and `<meta>` tags in `index.html`, or from `widget.json` for OpenUI widgets.

## Print-safe controls

Elements inside a widget with `class="janus-no-print"`. Janus hides them in print and PDF export; the rest of the widget prints. See `docs/decisions/2026-11-30-print-safe-controls.md`.

## Loading shell

The static skeleton Janus mounts in a block while it reads widget files and local assets. Janus measures the rendered widget and reuses that height for the next shell; `min-height` in the block config is an optional override. The shell is replaced when the widget mounts and is hidden in print.

## Shadow DOM

The per-block DOM and CSS isolation Janus renders blocks in. It scopes CSS and DOM, not JavaScript. It is not a security boundary.
