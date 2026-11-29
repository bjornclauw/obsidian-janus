---
title: Split main.ts into focused modules
summary: Extract renderer.ts and api.ts; main.ts keeps plugin wiring; tests use explicit dependencies
status: done
blocked_by: 01-collapse-api-surface.md
phase: 02
review_status: reviewed
---

# Split main.ts into focused modules

## Context from the plan

**Goal:** `main.ts` shrinks to plugin wiring; rendering and vault/state operations own their modules and test seams.

**Covers:** [Phase 02](../phase-02-module-split.md) in full; [plan](../plan.md) acceptance checks "main.ts drops to plugin wiring", "tests stop assigning private fields", and the DOMContentLoaded duplication fold-in.

**Current behavior:** All five responsibilities live in `main.ts`; tests construct a full plugin and poke `plugin.writeFolders` / `plugin.stateStore`.

**Out of scope:** Widget-facing api changes (task 01); new features.

## What to build

- Confirm the final module layout with `design-code-interfaces` before moving code.
- `src/renderer.ts`: `renderWidget`, scoped document/window proxies (shared DOMContentLoaded helper), picker, widget-file loading.
- `src/api.ts`: api object, vault/state/frontmatter/navigation operations, write/read policy; state store passed in as a `Map`, not a module singleton.
- `main.ts`: wiring only (settings, code-block processor registration, command, settings tab, unload cleanup); state store still cleared on unload.
- Shared helpers (`isFile`, `isFolder`, `errorMessage`) live in one place both modules can import.
- Reshape `_internals` to export from the new modules; update `test/main.test.js`; rework both test files to explicit dependencies (api module takes `{ app, settings, stateStore, policy }`).

## Acceptance checks

- [x] `npm test` passes with the new test seams. (31/31 pass)
- [x] `npm run build` passes. (typecheck + production build)
- [x] main.ts contains only plugin wiring. (76 lines: settings, processor registration, command, settings tab, api/renderer construction)
- [x] No test assigns plugin private fields; dependencies are explicit. (tests construct `JanusApi(app, policy, stateStore)`; no `JanusPlugin` in tests)
- [x] The DOMContentLoaded fake-event logic exists once. (`fireWhenReady` helper in renderer.ts)
- [x] MarkdownRenderChild lifecycle (unload callbacks, offref, window listener removal) unchanged.

## Tests

Same behavior coverage as today; seams change only (phase 02 Testing notes). Run `npm test` and `npm run build`.

## Documents to check

- Decision note: `docs/decisions/2026-11-11-widget-api-typed-methods-no-string-dispatch.md` — still accurate ("or the extracted API module" matches the new tests).
- `work/structure-refactor/plan.md` (module-split acceptance checks)
- User docs (`README.md`, `_UI/README.md`, `_UI/LLM-GUIDE.md`) describe behavior only; no changes needed.

## Comments

- 2026-11-11 Implemented: `src/api.ts` (`JanusApi` + `parsePolicy` + `WritePolicy`/`StateEntry` types; explicit `(app, policy, stateStore)` deps), `src/renderer.ts` (`WidgetRenderer` + module-level scoped DOM/window proxies + shared `fireWhenReady` helper), `main.ts` reduced to wiring. `isFile`/`isFolder`/`errorMessage` moved to `core.ts`. Tests construct `JanusApi` directly with a policy object; `JanusApi` added to `_internals`. Verified: `npm run typecheck`, `npm test` (31/31), `npm run build` all pass. Sizes: main.ts 1075→76 lines, api.ts 570, renderer.ts 329.
