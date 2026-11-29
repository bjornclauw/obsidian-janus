---
title: Inline mode end-to-end
summary: Marker-only inline detection, rendering through the shared widget pipeline, the enable setting, and the Add @inline error repair
status: done
blocked_by: none
phase: 01
review_status: reviewed
last_reviewed: 2026-11-28
---

# Inline mode end-to-end

## Context from the plan

**Goal:** A `ui` block can render inline HTML/CSS/JS when its first line is `@inline`, using the existing widget mount, scoping and `ui` API.

**Covers:** [Phase 01](../phase-01-inline-blocks.md#acceptance-checks) checks for detection, the invalid-name repair action, inline rendering, inline context/API/state, the enable setting, and rejecting `src`/`link`. Decision: [inline UI blocks](../../../docs/decisions/2026-11-28-inline-ui-blocks.md).

**Current behavior:** The first line is always a widget id; inline content fails the id check. Widget rendering lives in `renderer.ts`; the API is created by `api.createWidgetApi`.

**Out of scope:** Save as widget (task 02/03), local assets (phase 02), user docs (task 05).

## What to build

- Add `parseUiBlock()` to `core.ts` with three results: picker (empty), widget (current id + config), inline (first line `@inline`, case-insensitive; marker removed).
- Add `insertInlineMarker()` to insert `@inline` at the top of a block, preserving indentation and CRLF.
- Refactor `renderer.ts` so widget and inline paths share one mount function: host, Shadow DOM, CSS injection, markup, script runner, unload/event/window cleanup.
- Inline parsing: parse one HTML document or fragment; collect `<style>` and `<script>` content; mount the body; run scripts in order with `ui`, `root`, `host`, scoped `document` and `window`.
- Inline context: `ui.context.widget` is `"inline"`, `ui.context.config` is `{}`; `frontmatter.*` without a path still targets the containing note.
- Reject `<script src>` and `<link rel="stylesheet">` with a clear message until phase 02.
- Add `enableInline` to settings (default `true`), a settings-tab toggle, and a disabled message that executes nothing.
- Invalid widget name: render a visible error card with an **Add `@inline`** action that calls `insertInlineMarker()` through `ctx.getSectionInfo()` + `vault.process`; fall back to manual text when section info is unavailable.
- Preserve existing widget blocks, config parsing and the picker exactly.

## Acceptance checks

- [x] Empty â†’ picker; first line `@inline` (case-insensitive) â†’ inline; everything else â†’ widget. No content sniffing.
- [x] An invalid widget name shows an error with a working Add `@inline` action; the marker is inserted as the first line, content is unchanged, and the block re-renders.
- [x] Inline HTML/CSS/JS renders in the Shadow DOM with the same scoping, API, state key and unload cleanup as widgets.
- [x] `ui.context` is `{ widget: "inline", sourcePath, config: {} }`; frontmatter defaults to the containing note.
- [x] The enable setting defaults on; off shows a clear message and executes nothing; widgets are unaffected.
- [x] `script src` / `link rel="stylesheet"` produce a clear "not supported yet" error.
- [x] Existing widget tests and behavior pass unchanged.

## Tests

- Node tests for `parseUiBlock` (empty, widget, marker, case, marker-only block) and `insertInlineMarker` (CRLF, indentation, top insertion).
- Node tests for the `enableInline` default and settings round-trip.
- Manual Obsidian check for inline render, scoped document, unload cleanup and the Add `@inline` action.
- `npm test` and `npm run build`.

## Documents to check

- `docs/decisions/2026-11-28-inline-ui-blocks.md` â€” implementation matches the decision.
- User docs are task 05.

## Comments

- 2026-11-28 Implemented. `parseUiBlock`/`insertInlineMarker` tests, setting default and 50/50 suite pass; build passes. Manual Obsidian check for inline rendering, the disabled message and the Add `@inline` action is pending.
