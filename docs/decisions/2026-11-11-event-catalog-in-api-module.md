---
title: Widget event catalog lives in the API module
summary: One event table in api.ts owns names, emitters and payloads; EventName derives from it and types.ts drops the union
status: accepted
review_status: reviewed
---

# Widget event catalog lives in the API module

## Choice

`api.ts` holds one table of widget events. Each entry owns the emitter (`app.vault` or `app.metadataCache`), the Obsidian event name, and the payload adapter. `EventName` is derived as `keyof typeof EVENT_SOURCES`, and event-name validation and `attachVaultEvent` both read the same table. `types.ts` no longer defines the `EventName` union, and `core.ts` no longer holds `EVENT_NAMES` or `isEventName`.

## Reason

The table needs the live `app` to reach the vault and metadata cache, so it belongs in the API layer rather than in pure `core.ts`. The alternative — keeping `EventName` in `types.ts` with a `Record<EventName, …>` table — would keep the type home convention but require writing each name twice. The project already chose one definition per behavior for the widget API surface (see `2026-11-11-widget-api-typed-methods-no-string-dispatch.md`), and this follows the same rule.

## Consequences

- Adding an event is one table entry; the compiler derives the union from it.
- A table entry's payload adapter is typed against the entry, so a wrong shape is a compile error.
- `types.ts` stays a module of data shapes; the `EventName` type is imported from `api.ts` where needed.
- The widget-facing event names, payloads, and `EVENT_INVALID` behavior do not change.

Decided 2026-11-11 for the event catalog work (`work/event-catalog/`).
