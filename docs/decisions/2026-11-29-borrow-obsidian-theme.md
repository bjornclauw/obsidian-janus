---
title: Borrow Obsidian's theme instead of a Janus palette
summary: Janus chrome and widgets use Obsidian theme variables for every colour, font and radius; there is no fixed Janus palette
status: accepted
review_status: reviewed
created: 2026-11-29
last_reviewed: 2026-11-29
---

# Borrow Obsidian's theme instead of a Janus palette

## Choice

Janus has no colour, font or radius tokens of its own. `styles.css` and the example widgets reference Obsidian's variables (`--text-normal`, `--background-secondary`, `--interactive-accent`, `--font-text`, `--radius-s` and so on). A widget may not ship a fixed palette for its normal surfaces or text.

This covers Janus chrome (picker, error box, inline actions, block header) and the example widgets. Data-series colours for charts are still open; see `DESIGN.md`.

## Reason

A `ui` block is rendered in the middle of a note. A fixed palette would either clash with the user's theme or need a light/dark duplicate of every colour, and it would break when the user switches theme, installs a theme snippet or uses a high-contrast theme. Obsidian variables already carry the correct contrast for the active theme, and CSS custom properties inherit into each widget's Shadow DOM, so the same reference works inside and outside it. Fixed palettes would also make Janus chrome look like a foreign object in reading view.

## Consequences

- The design language documents variable names instead of hex values, so the dashboard cannot show colour swatches for them.
- Contrast is owned by the active theme; Janus must not lower it with opacity or fixed overlays.
- Widget authors get one rule: use the documented Obsidian variables, no hex codes.
- Every UI change is checked in the default light and dark themes, and in at least one third-party theme.
- A widget that truly needs a fixed colour (chart series) needs an explicit exception, not a new palette.

Decided 2026-11-29 while writing `DESIGN.md`.
