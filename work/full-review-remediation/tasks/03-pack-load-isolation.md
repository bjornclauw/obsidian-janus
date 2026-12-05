---
title: Isolate OpenUI pack loading failures
summary: Skip a broken pack with a warning instead of disabling every OpenUI block.
status: done
blocked_by: none
phase: none
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Isolate OpenUI pack loading failures

## Context

`OpenUiPackRegistry.load` throws from the first bad manifest or `render.js`; `getRuntime` then
rejects, so one broken pack disables all OpenUI blocks.

## What to build

- Load each pack independently: manifest, render script and CSS.
- Keep a per-pack renderer map and only merge it after the pack loads successfully.
- On failure, skip that pack, record a warning and log it; healthy packs still load.
- Add a `warnings` list to `OpenUiRuntime` for tests and future diagnostics.
- Keep the existing â€œno packsâ€ result when every pack fails.

## Acceptance checks

- [x] A good pack still renders when another pack has invalid JSON or a throwing script.
- [x] The bad pack is absent from the runtime, prompt and schema.
- [x] The runtime records a warning naming the bad pack.
- [x] The all-packs-fail case still returns null.
- [x] `npm test` passes.

## Tests

- Add a registry test with one good test pack and one broken pack.

## Comments

- 2026-12-05 Implemented: bad packs are skipped with a warning; the healthy test pack still renders. Covered by the registry isolation test.
