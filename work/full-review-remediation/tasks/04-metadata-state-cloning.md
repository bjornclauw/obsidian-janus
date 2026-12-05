---
title: Clone metadata arrays and state reads
summary: Stop widget code from mutating cached metadata or the live state store.
status: done
blocked_by: none
phase: none
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Clone metadata arrays and state reads

## Context

`toPlainFrontmatter` copies arrays by reference and has a `__proto__` sink. `state.get` returns
the stored object, so a widget can mutate state without validation or notification.

## What to build

- Skip `__proto__`, `constructor` and `prototype` in `toPlainFrontmatter`.
- Copy array values before returning them.
- Return a JSON clone from `state.get`; leave `state.set` validation unchanged.

## Acceptance checks

- [x] Mutating a returned frontmatter array does not change the cached source.
- [x] A `__proto__` frontmatter key is not copied.
- [x] Mutating a returned state object does not change the stored value.
- [x] Primitive state values read unchanged.
- [x] `npm test` passes.

## Tests

- Add pure tests for `toPlainFrontmatter` and the state accessor.

## Comments

- 2026-12-05 Implemented: arrays are copied, reserved keys are skipped, and state reads are cloned. Covered by the metadata/state tests.
