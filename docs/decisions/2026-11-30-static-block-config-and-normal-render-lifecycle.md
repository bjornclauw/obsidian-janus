---
title: Static block config and normal render lifecycle
summary: Keep block config author-controlled by default; the config editor and other writes use the normal render lifecycle
status: accepted
superseded_in_part: 2026-12-02-keep-widget-mounted-after-its-own-write.md
review_status: reviewed
created: 2026-11-30
last_reviewed: 2026-12-02
---

# Static block config and normal render lifecycle

## Partial supersession

A widget's own `janus.block.setConfig` write is now handled by `2026-12-02-keep-widget-mounted-after-its-own-write.md`: Janus moves the live widget into the re-rendered block, updates its config in place and does not run `script.js` again. The rest of this decision still applies: block config stays author-controlled, and the config editor, source edits and other writes follow the normal render lifecycle.

## Decision

Block config is author-controlled by default. Users may edit it with Janus's config editor, and widgets may explicitly update a small durable choice through `janus.block.setConfig`. The config editor's writes change the note source and use Obsidian's normal render lifecycle; the widget's own config write keeps it mounted, as described above.

Janus does not adopt a host on ordinary re-renders and does not guess which block a render belongs to. Adoption is limited to the widget's own recorded config write, described above.

Runtime state uses the existing storage layers:

- `janus.state` for temporary UI state that should survive a re-render during the current plugin session.
- Note properties for most durable runtime values; block config for a small durable choice when explicitly updated by the widget.
- `Janus/data/` for actual files a widget creates, such as exports, not for runtime settings.

## Why

Obsidian owns the lifetime of rendered Markdown containers. Moving a host after the owning container is removed adds a second lifecycle system and creates races around duplicate renders, split views and cleanup. A conventional remount is predictable and lets `janus.onUnload` remain the single cleanup path. This reasoning still applies to ordinary re-renders; the widget's own config write is narrow enough to match exactly, as the 2026-12-02 decision describes.

Interactive widgets should keep transient and high-frequency UI state in `janus.state`. Durable settings generally belong in note properties; a small user-facing choice can live in block config when the widget writes it explicitly. Other note and config writes may cause an ordinary note re-render, which the widget handles through cleanup and restoration.

## Consequences

- `janus.block.setConfig` updates key-value config on the block containing the widget.
- The Live Preview config editor remains available; its save performs a normal re-render.
- Use `janus.block.setConfig` sparingly for small durable choices that benefit from being visible in the block; store other durable runtime values in note properties.
- A note-property or note-body write may still cause a normal re-render. Widgets must clean up and restore their display from current data.
- Config-only edits keep the same `janus.state` identity. State is keyed by note path, block position and widget identity (widget id for named widgets; inline content for inline blocks).
- The loading shell reserves space while local files load. A suitable `min-height` reduces layout shift, but it does not preserve focus or in-flight requests across a real remount.

## Sample widgets

- A town selected by search or IP lookup is stored as one `city` key-value in the weather block config; coordinates are geocoded at startup. Browser GPS coordinates are temporary because they do not provide a city name. Chart and unit choices use `janus.state`.
- Section header values are stored in note properties and use a static `property-prefix` block setting.
