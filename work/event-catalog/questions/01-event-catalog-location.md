---
title: Where the event catalog lives
summary: Derive EventName from an api.ts table, or keep EventName in types.ts and tie the table to it
status: resolved
blocked_by: none
type: choice
options:
  - Table in api.ts; derive EventName from it
  - Keep EventName in types.ts; table typed Record<EventName, …>
---

# Where the event catalog lives

## Question

The single source for event names can sit in either module. Which should it be?

**Option 1 — table in `api.ts`, derive the type.** `const EVENT_SOURCES = { modify: …, create: …, … } as const` in `api.ts`; `export type EventName = keyof typeof EVENT_SOURCES`. The union moves out of `types.ts`. Truly one definition; `types.ts` becomes types-only for data shapes.

**Option 2 — keep `EventName` in `types.ts`.** The union stays with the other shared types; `api.ts` declares the table as `Record<EventName, EventSource>`. The compiler forces the table to be complete, so the two lists cannot drift at runtime, but the name is still written twice.

## Why it matters

This sets where a future contributor looks when adding an event, and whether `types.ts` stays the single home for shared types. Option 1 is one edit per event and one definition; option 2 keeps the project's type-home convention at the cost of a compile-checked duplicate.
## Answer

Table in api.ts; derive EventName from it.

## Comments

- 2026-11-11 Answered on the dashboard: the table lives in `api.ts` and `EventName` is derived from it; `types.ts` drops the union.
