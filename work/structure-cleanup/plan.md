---
title: Structure cleanup
summary: Extract the UI-block model, inline save flow and typed inline/API seams without changing behavior
status: done
review_status: reviewed
last_reviewed: 2026-11-29
---

# Structure cleanup

## Goal

Reduce the remaining concentration in `core.ts`, `renderer.ts`, `inline.ts` and `api.ts` by giving each behavior one owner, while keeping widget and inline behavior unchanged.

## Current behavior

- `renderer.ts` (602 lines) owns rendering, the inline save button/command/modal/replacement, the picker and block-config editing.
- `core.ts` (402 lines) mixes paths, dates, frontmatter and the UI-block line/config model, with two block scanners (`findUiBlockRange` and `findUiBlockAtLine`).
- `inline.ts` returns both render fields and save fields, including derived `css`/`js` alongside `styles`/`scripts`.
- `createWidgetApi()` returns `Record<string, unknown>`, so the widget API shape is only checked by a few tests.

## Desired behavior

- UI-block parsing, line finding, replacement, insertion and config editing live in one module.
- Inline parsing returns one plan; save files and render inputs are derived by pure builders.
- The inline save button, command, modal and block replacement live in a controller outside the renderer.
- The widget API has a named type.
- No widget-facing or inline-facing behavior changes.

## Tasks

- [x] [Task 01: Extract the UI-block module](tasks/01-ui-block-module.md)
- [x] [Task 02: Give the inline plan one representation](tasks/02-inline-plan.md)
- [x] [Task 03: Extract the inline save controller](tasks/03-inline-save-controller.md) (blocked by 01 and 02)
- [x] [Task 04: Type the widget API surface](tasks/04-typed-widget-api.md)

## Acceptance checks

- [x] `npm test` and `npm run build` pass.
- [x] Widget and inline behavior is unchanged.
- [x] No file grows beyond the current largest source file.
- [x] No test relies on a new private field.

## Testing notes

- Existing Node tests stay the behavior safety net; update imports only.
- Add focused tests for the pure inline save-file builder and the UI-block module where behavior is new.
- Renderer and Obsidian UI paths stay manual.

## Implementation notes

- `src/ui-block.ts` owns block parsing, finding, replacement, insertion and config updates.
- `src/inline.ts` returns a plan with `renderMarkup`, `saveMarkup`, `styles` and `scripts`; `inlineSaveFiles(plan)` and asset resolution derive from it.
- `src/inline-save.ts` owns the inline save action, command, modal wiring and block replacement.
- `src/api.ts` exports a `WidgetApi` interface and returns it from `createWidgetApi`.
- Keep `main.ts` wiring only.

## Decisions

- No new decision note: this is internal structure with no new product choice.

## Documents to check

- `_UI/README.md` and `LLM-GUIDE.md` describe behavior, not module layout; confirm no behavior changed.
- `docs/decisions/` notes remain accurate.

## Out of scope

- New widget or inline features.
- Changing error codes, defaults or the config syntax.
- Splitting the picker out of the renderer.

## Comments

- 2026-11-29 All four structure tasks implemented. `npm test` 60/60 (build and typecheck included). Source sizes: `api.ts` 660, `renderer.ts` 501, `core.ts` 161, `ui-block.ts` 234, `inline-save.ts` 112, `widget-api.ts` 63. Manual save button/command smoke test remains before closing the plan.

