---
title: Collapse the widget API surface
summary: createWidgetApi calls typed methods directly; executeApi and the method-name switch are removed; tests and docs updated
status: done
blocked_by: none
phase: 01
review_status: reviewed
---

# Collapse the widget API surface

## Context from the plan

**Goal:** Each widget-API method is defined in one code place instead of three, with full type checking across the widget boundary.

**Covers:** [Phase 01](../phase-01-api-surface.md) in full; [plan](../plan.md) acceptance checks "widget-facing API and error codes unchanged", "every API method defined in one code place"; decision note `docs/decisions/2026-11-11-widget-api-typed-methods-no-string-dispatch.md`.

**Current behavior:** `createWidgetApi` builds closures that call `call(method, args)`; `executeApi` re-parses the string and re-validates with `expectString`. Tests go through `plugin.executeApi(...)`.

**Out of scope:** Module split (task 02); any widget-facing behavior change except `UNKNOWN_METHOD` disappearing (an accepted consequence).

## What to build

- `createWidgetApi` calls the typed private methods directly, one for one; keep the current closure-level coercion (`path ?? context.sourcePath`, `String(content)`, `options ?? {}`).
- Remove `executeApi`, `call`, and `expectString` where only the closure caller remains.
- Merge the shared invalid-settings + folder check of `assertWritePolicy` and `assertWriteFolder` into one helper.
- Rewrite `test/api.test.js` to call the typed methods; drop the unknown-method test; keep one test that goes through the api object to pin the widget-facing shape.
- Remove `UNKNOWN_METHOD` from the error-code lists in `examples/vault/_UI/README.md` and `examples/vault/_UI/LLM-GUIDE.md`.

## Acceptance checks

- [x] `npm test` passes with api.test.js asserting the same behaviors via typed methods. (31/31 pass)
- [x] `npm run build` passes. (typecheck + production build)
- [x] No method-name switch remains; every API method has one code definition. (`executeApi`, `call`, `expectString` removed; `frontmatterGet`, `frontmatterUpdate`, `openPath`, `notify` extracted)
- [x] All other error codes keep their exact messages (widgets may match on them).
- [x] `UNKNOWN_METHOD` is gone from both docs' error-code lists. (`_UI/README.md`, `_UI/LLM-GUIDE.md`)

## Tests

Rewrite `test/api.test.js` per phase 01 Testing notes: same FakeVault, same assertions, typed entry points; one api-object shape test. Run `npm test` and `npm run build`.

## Documents to check

- `examples/vault/_UI/README.md`, `examples/vault/_UI/LLM-GUIDE.md` — error-code lists updated (UNKNOWN_METHOD removed).
- Decision note: `docs/decisions/2026-11-11-widget-api-typed-methods-no-string-dispatch.md` — unchanged, matches implementation.

## Comments

- 2026-11-11 Implemented: api object calls typed methods directly (`frontmatter.get/update` default-path `||` semantics preserved); `executeApi`, `call`, `expectString` removed; write-policy checks deduped into `assertWritePolicyConfigured`/`assertInWriteFolders` with identical error precedence; api.test.js rewritten onto typed seams plus a new api-object shape test; both docs' error-code lists dropped `UNKNOWN_METHOD`. Verified: `npm run typecheck`, `npm test` (31/31), `npm run build` all pass.
