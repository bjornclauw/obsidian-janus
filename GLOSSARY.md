---
title: Glossary
summary: Agreed project terms for the Janus plugin.
---

# Glossary

Project-specific terms. Add a term here when its meaning is agreed; do not rename established terms silently.

## Janus

The plugin itself (manifest id `janus`). Chosen 2026-11-11; replaces the earlier working name "UI Bridge". See `docs/decisions/2026-11-11-plugin-renamed-janus.md`.

## Widget

A self-contained piece of HTML, CSS and JavaScript in `_UI/widgets/<id>/` (`index.html`, `style.css`, `script.js`) that Janus loads from the vault and renders inside a note. No build step, no framework.

## ui code block

A fenced ` ```ui ` code block in a note that names a widget and passes optional `key: value` configuration lines to it. An empty block shows the picker.

## Picker

The card grid an empty `ui` code block renders, listing available widgets read from `_UI/widgets` (via `<title>` and `<meta name="description">`/`<meta name="icon">`).

## Shadow DOM

The per-widget DOM/CSS isolation Janus renders widgets in. It scopes CSS and DOM, not JavaScript — it is not a security boundary.
