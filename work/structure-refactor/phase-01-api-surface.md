---
title: Collapse the widget API surface
summary: createWidgetApi calls typed methods directly; executeApi and the method-name switch are removed
status: done
review_status: reviewed
phase: 01
type: phase
---

# Phase 01 — Collapse the widget API surface

## Problem

Each widget-API method is defined in three coupled places: the api object built by `createWidgetApi` (main.ts:386-424), the `executeApi` method-name switch (main.ts:579-690), and the user docs. The `call(method, unknown[])` indirection discards type information, so arguments are coerced in one place and re-validated in another (`expectString` at main.ts:692).

## Desired result

- `createWidgetApi` calls the typed private methods directly. Each closure keeps its current argument coercion (`path ?? context.sourcePath` defaults, `String(content)`, `options ?? {}`) so the widget-facing behavior is identical.
- `executeApi`, `call`, and `expectString` are removed.
- `test/api.test.js` calls the typed methods directly instead of `plugin.executeApi(method, args, context)`.
- The write-policy duplication is folded in: `assertWritePolicy` and `assertWriteFolder` share the invalid-settings check and folder check through one helper.

## Scope

- Only internal structure. Widget-facing method names, arguments, return shapes, and settings defaults do not change.

## Edge cases

- The error code `UNKNOWN_METHOD` disappears: it was produced only by the removed dispatch switch. A widget calling a nonexistent method (e.g. `ui.vault.destroy`) now gets a normal `undefined is not a function` TypeError instead. `UNKNOWN_METHOD` must be removed from the error-code lists in `examples/vault/_UI/README.md` and `examples/vault/_UI/LLM-GUIDE.md`.
- The api.test.js test "executeApi rejects unknown methods" is removed with the seam.
- All other error codes (`PATH_INVALID`, `NOT_FOUND`, `CONFLICT`, `WRITE_*`, `STATE_*`, `ARGS_INVALID`, …) must keep their exact messages, since widgets may match on them.
- The delete-confirm flow and state scoping pass through unchanged; only the call path changes.

## Acceptance checks

- [x] `npm test` passes; api.test.js asserts the same behaviors against typed methods. (38/38)
- [x] `npm run build` (typecheck + production build) passes.
- [x] Every API method is defined in one code place (no method-name switch).
- [x] Error-code lists in `_UI/README.md` and `LLM-GUIDE.md` no longer name `UNKNOWN_METHOD`.
- [x] Widget scripts in `examples/vault/_UI/widgets/` keep working (no api object shape change). (they use `ui.context.config`, `ui.navigation.open`, `ui.onUnload` and `ui.vault.create`/`createFolder`/`listFiles`, all unchanged)

## Gate

Result: passed 2026-11-28.

Reviewed `d8022bc..HEAD` against the old dispatch. `npm test` (typecheck, build, 38/38 tests) passes. Error strings match the former `executeApi` cases; the only removed code is `UNKNOWN_METHOD`, as accepted in Edge cases.

## Testing notes

- Rewrite the `plugin.executeApi(...)` calls in `test/api.test.js` to direct typed-method calls (`plugin.createFile(...)`, `plugin.writeFile(...)`, `plugin.stateGet(...)` etc.). Assertions, fakes, and behavior coverage stay the same.
- The api object closures are exercised indirectly through the widget path; keep at least one test that goes through the api object (e.g. `createWidgetApi`'s `vault` object) to pin the widget-facing shape.

## Implementation notes

- Decision: `docs/decisions/2026-11-11-widget-api-typed-methods-no-string-dispatch.md`.
- Methods referenced by the api object: vault listNotes/listFiles/read/readMany/readJSON/stat/exists/create/write/append/prepend/createFolder/move/delete/writeJSON, frontmatter get/update, navigation open, dates today, state get/set/delete/clear, ui notify/confirm. Typed calls replace the `call(...)` closures one for one.
- `expectString` validation of `content`/`text` becomes unnecessary where the closure already coerces; keep the typed signatures and drop the re-check only where the caller is the closure.

## Related documents

- `work/structure-refactor/plan.md` (umbrella plan)
- `examples/vault/_UI/README.md`, `examples/vault/_UI/LLM-GUIDE.md` (error-code lists to update)

## Out of scope

- Module split of main.ts (phase 02).
- Any change to method behavior, defaults, or new API methods.
