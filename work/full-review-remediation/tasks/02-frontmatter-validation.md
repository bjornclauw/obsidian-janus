---
title: Validate frontmatter update values and size
summary: Require JSON values and enforce maxWriteBytes on frontmatter updates.
status: done
blocked_by: none
phase: none
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Validate frontmatter update values and size

## Context

`frontmatterUpdate` validates keys but accepts arbitrary values and never applies the write-size
cap.

## What to build

- Accept JSON-shaped values: null, string, boolean, finite number, arrays and records.
- Reject undefined, functions, symbols, bigint, non-finite numbers and cyclic values with
  `ARGS_INVALID`.
- Serialize the patch and reject it with `WRITE_TOO_LARGE` when it exceeds `maxWriteBytes`.
- Keep the existing key checks and `ARGS_INVALID` messages for keys.

## Acceptance checks

- [x] Nested objects and arrays within the cap are accepted.
- [x] A non-JSON value is rejected with `ARGS_INVALID`.
- [x] An oversized patch is rejected with `WRITE_TOO_LARGE`.
- [x] Reserved keys still reject with `reserved property name`.
- [x] `npm test` passes.

## Tests

- Add API tests for a large string, a nested value, `undefined`, and a cyclic value.

## Comments

- 2026-12-05 Implemented: JSON value validation and patch-size check. Covered by the frontmatter API test.
