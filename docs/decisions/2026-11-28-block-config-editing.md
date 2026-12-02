---
title: Widgets can edit their own block config
summary: ui.block.setConfig writes key value lines into the current named widget's ui block; inline blocks are unsupported
status: superseded
superseded_by: 2026-11-30-static-block-config-and-normal-render-lifecycle.md
review_status: reviewed
last_reviewed: 2026-11-28
created: 2026-11-28
---

# Widgets can edit their own block config

> Superseded on 2026-11-30 by [Static block config and normal render lifecycle](2026-11-30-static-block-config-and-normal-render-lifecycle.md). This record describes the earlier API and behavior for historical context.
>
> **Update 2026-12-02:** a widget's own `janus.block.setConfig` write keeps the widget mounted again, in the narrower form described in [Keep a widget mounted after its own config write](2026-12-02-keep-widget-mounted-after-its-own-write.md).

## Choice

Named widgets and inline blocks with a trailing `@config` section can call `ui.block.setConfig(patch)` to rewrite `key: value` lines in their own `ui` code block. The renderer locates the block through `MarkdownPostProcessorContext.getSectionInfo()`, validates the patch, preserves the rest of the block and its line endings, and writes through `Vault.process`.

Values are text, numbers or booleans; `null` removes a line. Inline blocks without `@config` have no config section and return `CONFIG_UNSUPPORTED`.

The `section-header` widget uses this instead of storing its text in frontmatter.

## Reason

A widget's per-block settings belong with the block, not in the note's frontmatter. Ten section headers would otherwise add dozens of frontmatter fields that clutter the Properties panel and mix UI text with note metadata. A shared JSON data file would move the text away from the block and complicate note copies and renames.

The existing `ui` block already has a small `key: value` config format. Writing back to it keeps the text visible in the note, makes copies self-contained, and lets a rendered control edit the same lines a user could edit by hand. It also gives future widgets a consistent way to offer inline settings.

## Consequences

- `ui.block.setConfig` is available to named widgets and to inline blocks that include a trailing `@config` section; inline blocks without it return `CONFIG_UNSUPPORTED`.
- The note is modified after a successful write and Obsidian normally re-renders the block. This record was superseded on 2026-11-30 by [Static block config and normal render lifecycle](2026-11-30-static-block-config-and-normal-render-lifecycle.md); Janus no longer carries the host across a render.
- Keys are restricted to letters, digits, `_` and `-`; patches are limited to 20 fields with primitive or `null` values.
- The helper preserves unknown lines and comments, but a key that appears more than once is collapsed to one line.
- `BLOCK_NOT_FOUND` means the renderer could not locate the code block, for example because the view no longer has section information.
- The method is scoped to the widget's own block through the renderer callback; widget code still has full privileges and can edit other files directly.
- Existing widgets read config through `ui.context.config`; after a write the block re-renders and the script reads the new values.

Decided 2026-11-28 for the `section-header` widget and the inline-widgets work.
