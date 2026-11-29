---
title: Structure refactor
summary: Split main.ts into focused modules and collapse the three-place API surface
status: done
review_status: reviewed
---

# Structure refactor

## Goal

Reduce `src/main.ts` (1075 lines, five responsibilities) to thin plugin wiring by giving widget rendering, the widget API, and vault/state operations their own modules, and by defining each widget-API method in one place instead of three. Widget-facing behavior stays exactly the same.

## Current behavior

- `src/main.ts` contains plugin lifecycle, widget rendering + Shadow DOM scoping + picker, the widget `ui` api object, a string-dispatch layer (`executeApi`), and ~20 private vault/state/frontmatter operations.
- Each API method exists in three coupled places: the api object (`createWidgetApi`, main.ts:386-424), the `executeApi` switch (main.ts:579-690), and the docs (`examples/vault/_UI/README.md`). The `call(method, unknown[])` indirection loses types, so `executeApi` re-validates strings the api object already coerced.
- Tests must construct the whole plugin and poke private fields (`plugin.writeFolders`, `plugin.stateStore`) in both test files.
- Small duplications: DOMContentLoaded fake-event logic in both the document and window proxies (main.ts:461-467, 505-511); `assertWritePolicy`/`assertWriteFolder` repeat the invalid-settings + folder check (main.ts:704-731).

## Desired behavior

- The widget `ui` API surface (method names, arguments, return shapes, error codes) is unchanged; widget scripts and `_UI/README.md` keep working as-is.
- `createWidgetApi` calls typed private methods directly; the string-dispatch layer (`executeApi`) is removed and tests call the typed methods directly (decision note 2026-11-11-widget-api-typed-methods-no-string-dispatch).
- `main.ts` keeps only plugin wiring: load/save settings, register the code-block processor, command, settings tab.
- Widget rendering + scoping + picker live in one module; vault/state/frontmatter operations live in another; shared helpers stay in `core.ts`.
- Tests target the extracted modules with explicit dependencies instead of private fields.

## Acceptance checks

- [x] `npm test` passes with tests updated to the new seams.
- [x] `npm run build` (typecheck + production build) passes.
- [x] Widget-facing `ui` API and error codes are unchanged (verified against `_UI/README.md`).
- [x] Each API method is defined in one code place.
- [x] No source file exceeds the current main.ts size; main.ts drops to plugin wiring only. (main.ts 85 lines, api.ts 630, renderer.ts 360)

## Testing notes

- Existing Node tests (`node --test test/main.test.js test/api.test.js`) keep their assertions; only the seams change: rewrite tests that call `plugin.executeApi(...)` to call the typed API methods or the extracted API module, and stop assigning private fields (`writeFolders`, `stateStore`) in favor of explicit dependencies or exported pure functions.
- Keep the `_internals` export shape working or update `test/main.test.js` accordingly.

## Implementation notes

- Draft module split: `renderer.ts` (renderWidget, scoped document/window proxies, picker), `api.ts` (api object, vault/state/frontmatter operations, write policy); `main.ts` becomes plugin wiring. Final layout is set with `design-code-interfaces`.
- Fold small duplications (D) into whichever task touches the code: the shared DOMContentLoaded helper into the scoping task, the write-policy merge into the API task.
- Task order (agreed 2026-11-11, question 02): task 01 collapses the API surface, task 02 splits the modules; duplications fold into the tasks that touch that code.

## Decisions

- `docs/decisions/2026-11-11-widget-api-typed-methods-no-string-dispatch.md` — the dispatch layer is removed; tests use typed seams.

## Documents to check

- `examples/vault/_UI/README.md` and `examples/vault/_UI/LLM-GUIDE.md` must stay accurate after the API task (check with check-docs-are-current when done).

## Tasks

- Phases and their tasks:
  - [x] [Phase 01 — Collapse the widget API surface](phase-01-api-surface.md) → [Task 01](tasks/01-collapse-api-surface.md)
  - [x] [Phase 02 — Split main.ts into focused modules](phase-02-module-split.md) → [Task 02](tasks/02-split-main-modules.md) (blocked by task 01)

## Out of scope

- Any change to widget-facing API behavior, error codes, or defaults.
- New plugin features.

## Comments

- 2026-11-28 Phase gates passed with `review-code-changes`; both phases are `done`/`reviewed` with `Result: passed 2026-11-28`. `npm test` (typecheck, build, 38/38 tests) passes on `d8022bc..HEAD`.
- 2026-11-28 Test seam decision: `test/main.test.js` calling internal typed methods (`assertWritePolicy`, `assertSize`, the state methods) is accepted. It follows `docs/decisions/2026-11-11-widget-api-typed-methods-no-string-dispatch.md`; `createWidgetApi` is the only public surface, and making these helpers public would widen the class for tests only.
- 2026-11-28 Renderer smoke test: the renderer has no automated coverage, but its code is a verbatim move from `main.ts`. One manual Obsidian check (render, picker, unload, delete confirmation) is recommended before the 1.0 release; it is release QA, not a gate for this refactor.
- [x] 2026-11-28 this plan is done, but is stuck in open — done: linked each phase to its task with `phase: 01`/`phase: 02` and added the matching `phase` field to the tasks; the dashboard now counts 2/2 phases and 2/2 tasks and marks the plan complete.
