---
title: Enforce the write-size cap on append and prepend
summary: Check the resulting file size, not only the appended or prepended delta.
status: done
blocked_by: none
phase: none
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Enforce the write-size cap on append and prepend

## Context

`JanusApi.editFile` validates only `text` before calling `vault.process`. Many small appends can
grow a note past `maxWriteBytes`.

## What to build

- Build the next content inside the `vault.process` callback.
- Run `assertSize` on the complete result before returning it.
- Keep the existing `expectedMtime` conflict behavior.

## Acceptance checks

- [x] An append that pushes a file past the cap rejects with `WRITE_TOO_LARGE`.
- [x] A prepend that pushes a file past the cap rejects with `WRITE_TOO_LARGE`.
- [x] The file is unchanged when the write rejects.
- [x] An append that stays under the cap still succeeds.
- [x] `npm test` passes.

## Tests

- Add API tests with a small `maxWriteBytes` and a file near the limit.

## Comments

- 2026-12-05 Implemented: the result of append/prepend is size-checked. Covered by the API size test.
