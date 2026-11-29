---
title: Split main.ts into focused modules
summary: Move widget rendering and the vault/state API out of main.ts; main.ts keeps plugin wiring only
status: done
review_status: reviewed
phase: 02
type: phase
---

# Phase 02 — Split main.ts into focused modules

## Problem

`src/main.ts` is 1075 lines with five responsibilities: plugin lifecycle, widget rendering + Shadow DOM scoping, picker UI, the widget api object, and ~20 private vault/state/frontmatter operations. Every feature touches the same file, and tests must construct the whole plugin and poke private fields (`plugin.writeFolders`, `plugin.stateStore`) to exercise small pieces.

## Desired result

- `src/renderer.ts` — widget rendering: `renderWidget`, the scoped document/window proxies (including the shared DOMContentLoaded helper), the picker (`renderWidgetPicker`, `listWidgets`, `chooseWidget`), and widget-file loading.
- `src/api.ts` — the widget api object (`createWidgetApi`), vault/state/frontmatter/navigation operations, write/read policy checks, and the state store with explicit dependencies.
- `src/main.ts` — plugin wiring only: load/save settings, register the code-block processor, the reload command, the settings tab, and unload cleanup.
- Tests target the extracted modules with explicit dependencies instead of private-field poking.
- The duplicated DOMContentLoaded fake-event logic in the document and window proxies is one shared helper after this stage.

## Scope

- File moves and dependency shaping only. Behavior, the widget-facing api surface, and error codes do not change.

## Edge cases

- The plugin passes `this.app`, settings, and `stateStore` explicitly to the extracted modules; no module reaches back into the plugin for state.
- The state store stays per-plugin-instance (cleared on unload) — pass it in as a `Map`, not a module-level singleton.
- `_internals` in main.ts is reshaped to export from the new modules; `test/main.test.js` imports accordingly.
- MarkdownRenderChild lifecycle (unload callbacks, event offref, window listener removal) must stay wired exactly as today.

## Acceptance checks

- [x] `npm test` passes with tests updated to the new seams. (38/38)
- [x] `npm run build` (typecheck + production build) passes.
- [x] main.ts contains only plugin wiring (no vault operations, no rendering, no scoping code).
- [x] Neither test file assigns plugin private fields; dependencies are explicit.
- [x] The DOMContentLoaded fake-event logic exists once.

## Gate

Result: passed 2026-11-28.

Reviewed `d8022bc..HEAD`. `renderWidget` and the unload sequence were diffed against the old `main.ts`: same Shadow DOM setup, same `MarkdownRenderChild` cleanup, same event/offref and window-listener removal. `fireWhenReady` is the single DOMContentLoaded path. Typecheck, build and 38/38 tests pass.

Test seam: JS tests driving internal typed methods (`assertWritePolicy`, `assertSize`, state methods) is accepted; see the plan's comment of 2026-11-28.

Limit: the renderer has no automated coverage. One manual Obsidian smoke test (widget render, picker, unload, delete confirmation) is recommended before the 1.0 release; it is release QA, not a gate for this refactor.

## Testing notes

- `test/api.test.js` imports the API module (or a small factory taking `{ app, settings, stateStore, policy }`) instead of constructing a full plugin with a fake app object; the FakeVault and assertions stay.
- `test/main.test.js` keeps testing the pure helpers through the module that exports them; private-field tests (write policy, size limit, state scoping) target the API module's typed surface.

## Implementation notes

- Order: run after phase 01 so the dispatch layer is already gone.
- Shared generic helpers (`isFile`, `isFolder`, `errorMessage`) move to `core.ts` or a small util module if both new files need them; do not duplicate them.
- `core.ts` stays pure (no obsidian `app` dependency beyond types).
- The final module layout is confirmed with `design-code-interfaces` before implementation starts.

## Related documents

- `work/structure-refactor/plan.md` (umbrella plan)
- `docs/decisions/2026-11-11-widget-api-typed-methods-no-string-dispatch.md`
- `src/main.ts`, `src/core.ts`, `src/types.ts`

## Out of scope

- Changes to the widget-facing api surface (phase 01 covers those).
- New features, settings changes, or picker redesigns.
