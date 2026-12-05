---
title: Normalize settings and validate dates
summary: Sanitize data.json settings and reject impossible date values.
status: done
blocked_by: none
phase: none
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Normalize settings and validate dates

## Context

`loadSettings` trusts `data.json`: `vaultRoot` bypasses `safePath`, and wrong-typed booleans
become truthy. Date parsing accepts invalid calendar parts and trailing junk.

## What to build

- Add `normalizeSettings` in core: `safePath` the vault root, accept only booleans for switches,
  parse the write size and fall back to defaults on invalid values.
- Use it from `JanusPlugin.loadSettings`.
- Validate month/day ranges and real calendar dates in `parseDateValue`; keep ISO datetime
  prefixes working.
- Validate `parseFileNameDate` parts without requiring an end anchor.

## Acceptance checks

- [x] A corrupted `vaultRoot` falls back to the default root.
- [x] String `"false"` does not enable a boolean setting.
- [x] Invalid and impossible dates return null; valid ISO datetimes still work.
- [x] `npm test` passes.

## Tests

- Add pure tests for `normalizeSettings`, `parseDateValue` and `parseFileNameDate`.

## Comments

- 2026-12-05 Implemented: normalizeSettings and calendar validation. Covered by the settings/date tests.
