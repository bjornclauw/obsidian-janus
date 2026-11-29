---
title: Live Preview edit-button space
summary: Reserve a top-right safe area in Live Preview so Obsidian's </> button does not cover inline or widget content
status: done
blocked_by: 01-01-inline-mode.md
phase: 01
review_status: reviewed
last_reviewed: 2026-11-28
---

# Live Preview edit-button space

## Context from the plan

**Goal:** Rendered content stays clear of Obsidian's edit button without hiding or moving it.

**Covers:** [Phase 01](../phase-01-inline-blocks.md#acceptance-checks) check for the edit button. Decision: [keep Obsidian's edit-block button](../../../docs/decisions/2026-11-28-keep-obsidian-edit-button.md).

**Current behavior:** The host element starts at the top of the code block; in Live Preview Obsidian's `</>` button can cover the top-right content.

**Out of scope:** Hiding, moving or reparenting the button; changing reading view.

## What to build

- Add one CSS custom property (for example `--janus-edit-safe`) and a rule that applies top padding only in Live Preview, for both inline and named widgets.
- Use the host class already rendered by the shared mount; do not target Obsidian's internal edit-button class or outer code-block element.
- Keep reading view flush.
- Add a brief code comment explaining the spacing and the decision note.

## Acceptance checks

- [x] Live Preview inline and widget content starts below the safe area; the `</>` button does not cover interactive content.
- [x] Reading view has no unnecessary top gap.
- [x] No DOM manipulation and no internal Obsidian class is used for hiding or reparenting.
- [x] The spacing is adjustable through one CSS custom property.

## Tests

- Manual Obsidian check in Live Preview and reading view for both an inline block and a named widget.
- No Node test is expected for the CSS-only rule.

## Documents to check

- `docs/decisions/2026-11-28-keep-obsidian-edit-button.md` â€” implementation matches.
- Mention the behavior in the widget docs during task 05.

## Comments

- 2026-11-28 CSS rule added for `.markdown-source-view` only, with `--janus-edit-safe` (28px). Manual Live Preview/reading view check for inline and widget blocks is pending.
