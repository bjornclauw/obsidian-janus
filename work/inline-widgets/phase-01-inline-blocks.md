---
title: Inline blocks and save as widget
summary: Render HTML/CSS/JS directly in ui code blocks, keep Obsidian's edit button clear, and save an inline block as a widget
type: phase
phase: 01
status: done
review_status: reviewed
last_reviewed: 2026-11-28
---

# Inline blocks and save as widget

## Goal

A `ui` code block can contain a complete HTML/CSS/JS UI and render with the existing widget pipeline, without a widget folder. An inline block can be promoted to a reusable widget. Obsidian's `</>` button no longer overlaps rendered content, without hiding it.

## Scope

- Inline detection and parsing.
- The inline on/off setting.
- The invalid-widget error with the "Add `@inline`" repair action.
- Save-as-widget action, modal, file split and optional block replacement.
- Live Preview safe area for the edit button, for inline blocks and named widgets.
- Docs and tests for the above.

Local `.js`/`.css` assets, remote URLs and ES modules are phase 02 or later.

## Acceptance checks

- [x] Detection is marker-only: empty → picker; first line `@inline` (case-insensitive) → inline; otherwise widget with the current id + config parsing. There is no content sniffing, so an HTML block without `@inline` is an error.
- [x] An invalid widget name renders a visible error with an "Add `@inline`" action. The action inserts the marker as the first line, preserves the content, re-renders, and leaves the note untouched if section info is unavailable.
- [x] An inline HTML document or fragment renders in the Shadow DOM with extracted `<style>` and `<script>` content. Scripts run in order with `ui`, `root`, `host`, scoped `document` and `window`; unload, event and window-listener cleanup match widgets.
- [x] Inline `ui.context` is `{ widget: "inline", sourcePath, config }`; `config` is empty without a trailing `@config` section. `ui.frontmatter.*` without a path still targets the containing note; `ui.state` is scoped to note + block source.
- [x] Inline is on by default. Turning it off shows a clear disabled message and executes no HTML/CSS/JS; widget blocks are unaffected.
- [x] A `<script src>` or `<link rel="stylesheet">` in an inline block is rejected with a clear message until phase 02.
- [x] An inline block with a trailing `@config` section exposes `ui.context.config` and lets `ui.block.setConfig` rewrite those lines; an inline block without it returns `CONFIG_UNSUPPORTED`.
- [x] The bottom-right save action and the command both open a modal with id, title, description, icon and "Replace this code block" (default on). Invalid or existing ids are rejected with a visible message; no silent overwrite. If `getSectionInfo()` is unavailable, saving still works without replacement and the modal says why.
- [x] Saving writes `_UI/widgets/<id>/index.html`, `style.css` and `script.js`; the picker lists the new widget; the optional replacement preserves fence indentation and CRLF; cancel leaves everything untouched.
- [x] Obsidian's `</>` button is not hidden or replaced. In Live Preview, inline and widget content starts below a reserved top-right safe area; reading view has no unnecessary gap.
- [x] `npm test` and `npm run build` pass. (57/57)
- [x] The phase's documents are current.

## Gate

Result: passed 2026-11-28.

<!-- Keep this line until every acceptance check passes; put pending checks in `## Comments`. Then replace it with `Result: passed YYYY-MM-DD`. -->

## Tasks

- [x] [Task 01: Inline mode end-to-end](tasks/01-01-inline-mode.md)
- [x] [Task 02: Save-as-widget service](tasks/01-02-save-widget-service.md) (blocked by task 01)
- [x] [Task 03: Save-as-widget UI](tasks/01-03-save-widget-ui.md) (blocked by task 02)
- [x] [Task 04: Live Preview edit-button space](tasks/01-04-edit-button-space.md) (blocked by task 01)
- [x] [Task 05: Inline docs and examples](tasks/01-05-docs.md) (blocked by tasks 01–04)

## Decisions

- `docs/decisions/2026-11-28-inline-ui-blocks.md`
- `docs/decisions/2026-11-28-keep-obsidian-edit-button.md`

## Documents to check

- `README.md` — feature summary, inline example, save flow, trust warning.
- `examples/vault/_UI/README.md` — inline syntax, API context, save-as-widget, edit-button note.
- `examples/vault/_UI/LLM-GUIDE.md` — when to use inline vs widget, fence-length caveat, `<style>`/`<script>` shape, no config.
- `examples/vault/Demo.md` — one inline example.
- `GLOSSARY.md` — "Inline block".

## Out of scope

- Vault-local `.js`/`.css` assets (phase 02).
- Remote CDN URLs and ES modules.
- Inline config formats other than the trailing `@config` section.
- Converting a named widget back into an inline block.

## Comments

- 2026-11-28 Tasks 01–05 implemented. `npm test` passes 57/57 (build and typecheck included). Manual Obsidian checks confirmed by the user on 2026-11-28.
- 2026-11-28 Review fix: command-palette save now uses `findInlineBlockAtLine()` and passes its `content` to the save dialog, so an inline `@config` section is not written into the saved widget HTML. Added a focused test; `npm test` 57/57. A command-palette smoke test with `@config` is still worth doing.
- 2026-11-28 Added after the task split: optional trailing `@config` for inline blocks and `ui.block.setConfig` for named widgets/inline blocks with `@config`. Save-as-widget copies those lines into the replacement widget block. Covered by `updateUiConfig`, `widgetBlockSource` and API tests; docs and the block-config decision note updated.
- [x] 2026-11-28 ok, all working — done: confirmed working; phase checks ticked, gate recorded as passed, phase marked done.

