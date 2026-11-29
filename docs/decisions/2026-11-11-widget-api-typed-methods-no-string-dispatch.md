---
title: Widget API calls typed methods; string dispatch removed
summary: The widget ui object calls typed methods directly, and executeApi is removed; tests use the typed seams
status: accepted
review_status: reviewed
---

# Widget API calls typed methods; string dispatch removed

## Choice

The widget `ui` object is built by calling typed, private API methods directly. The `executeApi(method, args)` string-dispatch layer is removed, and the tests (`test/api.test.js`) call the typed methods (or the extracted API module) instead of going through a method-name string switch.

## Reason

Each API method was defined in three coupled places: the api object, the dispatch switch, and the user docs. The `call(method, unknown[])` indirection discarded type information, so arguments were coerced in one place and re-validated in another. Removing the dispatch layer leaves one definition per method with full type checking across the widget boundary.

Keeping `executeApi` as a test-only seam was considered and rejected: nothing in production calls it with a string, so it would exist solely to preserve the old test style while keeping the duplicate method table alive.

## Consequences

- Adding or renaming an API method no longer requires editing a switch.
- Tests are rewritten against the typed seams; the private-field poking (`plugin.writeFolders`, `plugin.stateStore`) moves to explicit dependencies where the modules are extracted.
- The widget-facing `ui` surface (method names, arguments, error codes) does not change; this decision is about internal structure only.

Decided 2026-11-11 for the structure refactor (`work/structure-refactor/`).
