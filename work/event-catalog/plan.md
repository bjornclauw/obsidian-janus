---
title: Single event definition
summary: Define widget event names once and derive the type and handlers from that source
status: done
review_status: reviewed
---

# Single event definition

## Goal

Each widget event name is defined in one place. Adding an event becomes one edit, and the type, validation, and handler wiring cannot drift apart.

## Current behavior

- `types.ts:17` holds the `EventName` union.
- `core.ts:12` holds `EVENT_NAMES` (typed as `EventName[]`) and `isEventName` (core.ts:34) uses it.
- `api.ts:180` holds `attachVaultEvent`, a `switch` with one case per name; a missing case falls to `default: throw EVENT_INVALID` at runtime.
- Adding an event today means three edits. The array is compiler-tied to the union, but the switch is not.

## Desired behavior

- One table is the source for the event catalog: each entry knows which emitter it listens to and how to shape the payload (`modify`/`create`/`delete` → `{ path }`, `rename` → `{ path, oldPath }`, `metadata` → `{ path }`).
- `EventName`, name validation, and `attachVaultEvent` all derive from that table.
- Widget-facing behavior is unchanged: same event names, same payloads, same `EVENT_INVALID` error, same subscription/unsubscribe behavior through `ui.events.on`.
- `EVENT_NAMES` and the standalone `isEventName` no longer exist as separate definitions (location depends on question 01).

## Acceptance checks

- [x] Adding a new event requires editing exactly one place.
- [x] TypeScript rejects a table entry whose payload shape does not match the table's type. (entries `satisfies Record<string, EventSource>`)
- [x] `npm test` and `npm run build` pass. (32/32 tests, typecheck + production build)
- [x] `ui.events.on` still accepts the five names, rejects unknown names with `EVENT_INVALID`, and unsubscribes correctly. (covered by "widget events subscribe by name and unsubscribe")

## Testing notes

- Existing tests do not cover `attachVaultEvent` or `isEventName`. Add a focused test for unknown-name rejection (`EVENT_INVALID`) and for one real subscription path through the table (e.g. `modify` delivers `{ path }` and `offref` removes it), using the existing obsidian stub's `Events`.
- The event-name list must stay identical; assert the exported names (or a subscription to each) to pin the catalog.

## Implementation notes

- The table needs the `app` to reach `vault`/`metadataCache`, so it lives in the API layer, not in pure `core.ts`.
- The table is the only definition of the catalog: `EventName` is derived from it, and `types.ts` and `core.ts` drop their copies.
- `EventRegistration` (`{ emitter, ref }`) already models what each entry returns; keep it.
- Preserve the current `EVENT_INVALID: <name>` message and the validation call in `createWidgetApi`.

## Decisions

- `docs/decisions/2026-11-11-event-catalog-in-api-module.md` — the table lives in `api.ts`; `EventName` derives from it.

## Documents to check

- `examples/vault/_UI/README.md` and `examples/vault/_UI/LLM-GUIDE.md` document the event names; confirm they still match after the change.

Checked 2026-11-28: both documents still list the five events with the same payloads (`README.md:220-230`, `LLM-GUIDE.md:172-175`). `npm test` (build + typecheck included) passes with 38/38 tests.

## Tasks

- Implemented as one task on 2026-11-11. `EVENT_SOURCES` in `api.ts` is the single definition; `EventName` derives from it; `EVENT_NAMES`/`isEventName` removed from `core.ts`, union removed from `types.ts`. New test covers the five names, `EVENT_INVALID` and a `modify` subscribe/unsubscribe round trip.

## Out of scope

- Adding or removing events.
- Changing event payloads or subscription semantics.
- The other survey candidates (test seam, policy unit, widget lifecycle).
