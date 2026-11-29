---
title: Verify the block header end to end
summary: Run the full manual matrix, the automated checks and the document sync for the block header
status: done
blocked_by:
  - 01-header-shell.md
  - 02-header-status.md
  - 03-header-actions.md
phase: none
review_status: reviewed
last_reviewed: 2026-11-29
---

# Verify the block header end to end

## Context from the plan

**Goal:** Prove the header works in every view and state, close the plan checks, and leave the user docs and design rules matching the built behavior.

**Covers:** [plan](../plan.md): acceptance check "Existing rendering, config, save and asset behavior is unchanged" and the full testing notes. All "Documents to check" entries, the plan's decisions, and the decision-note question.

**Current behavior:** Tasks 01–03 add the header, status and actions. No single check has covered the whole matrix or the documentation.

**Out of scope:** New behavior or visual changes beyond fixes found by the matrix.

## What to build

- Run the manual matrix in Obsidian:
  - inline and named blocks;
  - zero, one and two local assets;
  - no config, config with values, and a config edit;
  - `chrome: none`;
  - inline disabled, malformed inline HTML, missing asset, missing widget file, and a widget that throws;
  - Live Preview, reading view and PDF export;
  - keyboard-only operation and the core `</>` button;
  - a narrow note width and the dark theme.
- Run `npm test` and `npm run build`.
- Sync the documents: `README.md`, `examples/vault/_UI/README.md`, `LLM-GUIDE.md`, `DESIGN.md` (remove the "planned" marking for the header), and `docs/decisions/2026-11-28-keep-obsidian-edit-button.md`. Update that decision note if the header changes the reserved-space rule; add a new decision note only if the choice needs its own reasoning.
- Tick the plan's acceptance checks and record the resolved decisions. Note any check that could not be run.
- Check that the header is absent from PDF export with both `@media print` and Obsidian's print class.

## Acceptance checks

- [x] Every plan acceptance check is ticked or has a recorded reason why it is not. — checked by user
- [x] The manual matrix passes in Live Preview, reading view and PDF export. — checked by user
- [x] The keyboard-only path reaches every header action, the menu and the core `</>`. — checked by user
- [x] The user docs and `DESIGN.md` describe the built header, actions, `chrome: none` and config editor.
- [x] The decision note is current and does not contradict the header.
- [x] `npm test` and `npm run build` pass.

## Tests

- The manual matrix above.
- `npm test` and `npm run build`.
- Re-check the tests added by tasks 01–03.

## Documents to check

- `work/block-chrome/plan.md`: acceptance checks, decisions, and the final status.
- `README.md`.
- `examples/vault/_UI/README.md`.
- `examples/vault/_UI/LLM-GUIDE.md`.
- `DESIGN.md`.
- `docs/decisions/2026-11-28-keep-obsidian-edit-button.md`.

## Comments

- 2026-11-29 Closed by the user after the header iterations. `npm test` 66/66 and `npm run build` pass; the latest build is published to `werk-vault`.
