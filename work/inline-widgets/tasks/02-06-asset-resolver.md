---
title: Local asset resolver and setting
summary: Add allowLocalAssets, vault-path validation and a shared reader for classic .js/.css assets
status: done
blocked_by: none
phase: 02
review_status: reviewed
last_reviewed: 2026-11-29
---

# Local asset resolver and setting

## Context from the plan

**Goal:** One tested seam for resolving and reading vault-local classic assets, used by inline blocks and widgets.

**Covers:** [Phase 02](../phase-02-local-assets.md#acceptance-checks) path rules, the `allowLocalAssets` setting and the shared loader groundwork. Decisions: [local classic assets only](../../../docs/decisions/2026-11-28-local-classic-assets-only.md), [block config](../../../docs/decisions/2026-11-28-block-config-editing.md).

**Current behavior:** `splitInlineHtml()` rejects every `script src` and stylesheet link. Widgets have no shared asset reader and no `allowLocalAssets` setting.

**Out of scope:** Rendering inline or widget assets (tasks 02-07/02-08), docs (02-09).

## What to build

- Add `allowLocalAssets` to settings, default `true`, with a settings-tab toggle.
- Add a small `src/assets.ts` module with pure path classification and an async reader:
  - vault-relative paths only; normalize separators;
  - reject hidden folders, `..`, absolute paths, non-`.js`/`.css` files and `http(s)://`/other schemes with clear error codes;
  - `_UI/lib/` is the documented convention but other allowed vault paths work;
  - read text from the vault with a clear missing/unreadable error.
- Keep the resolver independent of the DOM and renderer so it can be tested with `FakeVault`.
- Do not change inline or widget rendering in this task.

## Acceptance checks

- [x] `allowLocalAssets` defaults on, persists and resets to the default.
- [x] Valid `.js`/`.css` paths under `_UI/lib/` and other vault folders resolve and read.
- [x] Hidden folders, `..`, absolute paths, remote URLs and wrong extensions fail with clear errors.
- [x] A missing file reports the path instead of silently returning empty content.
- [x] No renderer behavior changes yet.

## Tests

- Node tests for path classification: valid, hidden, escape, remote, wrong extension.
- Node tests for reading with `FakeVault`, including missing and unreadable files.
- Node test for the default setting and settings round-trip.
- `npm test` and `npm run build`.

## Documents to check

- `docs/decisions/2026-11-28-local-classic-assets-only.md` — path rules and classic-only restriction.
- User docs are task 02-09.

## Comments

- 2026-11-28 Implemented `src/assets.ts` (`assetPath`, `readLocalAsset`), the `allowLocalAssets` setting and settings toggle. Path/read tests pass; `npm test` 59/59. Review fix: `assetPath()` now rejects leading-slash absolute paths, and the task check no longer claims module handling (that belongs to task 02-07).
