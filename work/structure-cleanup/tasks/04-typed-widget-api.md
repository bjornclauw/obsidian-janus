---
title: Type the widget API surface
summary: Define a WidgetApi interface and return it from createWidgetApi instead of Record
status: done
blocked_by: none
phase: none
review_status: reviewed
last_reviewed: 2026-11-29
---

# Type the widget API surface

## Context from the plan

**Goal:** The widget API shape is checked by TypeScript instead of a few runtime assertions.

**Covers:** [Plan](../plan.md) desired behavior and acceptance checks.

**Current behavior:** `createWidgetApi()` returns `Record<string, unknown>` even though it builds context, onUnload, block, vault, frontmatter, navigation, dates, events, state and ui.

**Out of scope:** Changing method behavior, signatures or error codes.

## What to build

- Define `WidgetApi` (and any small namespace interfaces) in `api.ts` with the current keys and broad argument/return types.
- Return `WidgetApi` from `createWidgetApi`.
- Keep the runtime object, freezing and coercion exactly as they are.
- Update any call sites that need the type.

## Acceptance checks

- [x] Every current namespace and method is present in `WidgetApi`.
- [x] `createWidgetApi` returns `WidgetApi`.
- [x] Existing API object tests pass unchanged.
- [x] `npm test` and `npm run build` pass.

## Tests

- Existing API shape tests.
- Typecheck catches the construction shape; no new runtime test.
- `npm test` and `npm run build`.

## Documents to check

- `_UI/README.md` and `LLM-GUIDE.md` API lists remain accurate.

## Comments

- 2026-11-29 Added `WidgetApi` in `src/widget-api.ts`; `createWidgetApi` returns it. `npm test` 60/60.
