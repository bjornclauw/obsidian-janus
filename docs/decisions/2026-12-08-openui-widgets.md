---
title: OpenUI programs can be named widgets
summary: A widget folder with index.openui (and optional widget.json) renders as an OpenUI block; OpenUI blocks can be saved as widgets
status: accepted
review_status: unreviewed
created: 2026-12-08
last_reviewed: 2026-12-08
---

# OpenUI programs can be named widgets

## Choice

A widget folder holding `index.openui` is an OpenUI widget. The block that names it is unchanged (`id` plus `key: value` config) and keeps the widget chrome; at render time its program and config are rendered as an OpenUI block with the same permission gates (Enable JavaScript, inline setting). `widget.json` optionally gives the picker `title`, `description` and `icon`. `index.openui` wins over the three-file form. "Save as widget" and the save command now accept OpenUI blocks and write these two files.

Config lines become `$variables` (overriding declared defaults), `$widget` and `$sourcePath` are provided, and the `block_set_config` mutation tool writes values into the block's config through `janus.block.setConfig`. Config and context come from the note and win over values remembered in memory.

## Reason

Both block kinds should be reusable the same way. Reusing the widget block grammar means no new syntax, picker or config editor, and the existing widget-folder watcher reloads notes on edits.

## Consequences

- Extends `2026-11-28-inline-ui-blocks.md` (save as widget) and the widget folder layout; the three-file format is unchanged.
- OpenUI widgets are refused when JavaScript is disabled, like OpenUI blocks.
- Widget state is keyed by widget id, as for other widgets.
