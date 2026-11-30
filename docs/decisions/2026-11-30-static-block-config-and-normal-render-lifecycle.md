---
title: Static block config and normal render lifecycle
summary: Keep block config author-controlled by default and use normal render lifecycle for explicit widget config writes
status: accepted
review_status: reviewed
created: 2026-11-30
last_reviewed: 2026-11-30
---

# Static block config and normal render lifecycle

## Decision

Block config is author-controlled by default. Users may edit it with Janus's config editor, and widgets may explicitly update a small durable choice through `ui.block.setConfig`. Every such write changes the note source and uses Obsidian's normal render lifecycle.

Janus does not carry a Shadow DOM host across a Markdown re-render. It does not use pending-adoption markers, render identity guesses, cooldowns or orphan timers.

Runtime state uses the existing storage layers:

- `ui.state` for temporary UI state that should survive a re-render during the current plugin session.
- Note properties for most durable runtime values; block config for a small durable choice when explicitly updated by the widget.
- `Janus/data/` for actual files a widget creates, such as exports, not for runtime settings.

## Why

Obsidian owns the lifetime of rendered Markdown containers. Moving a host after the owning container is removed adds a second lifecycle system and creates races around duplicate renders, split views and cleanup. A conventional remount is predictable and lets `ui.onUnload` remain the single cleanup path.

Interactive widgets should keep transient and high-frequency UI state in `ui.state`. Durable settings generally belong in note properties; a small user-facing choice can live in block config when the widget writes it explicitly. Both note and config writes may cause an ordinary note re-render, which the widget handles through cleanup and restoration.

## Consequences

- `ui.block.setConfig` updates key-value config on the block containing the widget.
- The Live Preview config editor remains available; its save performs a normal re-render.
- Use `ui.block.setConfig` sparingly for small durable choices that benefit from being visible in the block; store other durable runtime values in note properties.
- A note-property or note-body write may still cause a normal re-render. Widgets must clean up and restore their display from current data.
- Config-only edits keep the same `ui.state` identity. State is keyed by note path, block position and widget identity (widget id for named widgets; inline content for inline blocks).
- The loading shell reserves space while local files load. A suitable `min-height` reduces layout shift, but it does not preserve focus or in-flight requests across a real remount.

## Sample widgets

- A town selected by search or IP lookup is stored as one `city` key-value in the weather block config; coordinates are geocoded at startup. Browser GPS coordinates are temporary because they do not provide a city name. Chart and unit choices use `ui.state`.
- Section header values are stored in note properties and use a static `property-prefix` block setting.
