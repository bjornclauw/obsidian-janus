---
title: Cover the held header in a scrolled editor
status: done
created: 2026-12-03
review_status: reviewed
last_reviewed: 2026-12-03
---

# Cover the held header in a scrolled editor

## Goal

Exercise the `scrollTop` branch of the header hold and assert the held header
stays at its pre-save viewport rectangle.

## Changes

- [x] Run `headerDuringSave` against a scrolled `.cm-scroller` (200px) with a
      spacer above and filler below the block.
- [x] Record the held header's viewport rectangle and require it to match the
      pre-save rectangle.
- [x] Require the scroller to stay scrolled after the save.

## Acceptance checks

- [x] `ONLY=headerDuringSave npm run test:browser` passes in all five render
      orders.
- [x] The full browser suite passes.

## Results

2026-12-03: the fixture uses `overflow:auto`, `max-height:420px`, a 300px
spacer above the block and 600px of filler below it. The held header matches
its pre-save rectangle within 1px in atomic, detached, overlap, old-first and
unload-first, and `scrollTop` stays at 200. Without the filler below, removing
the old block lets the editor clamp `scrollTop`; that is editor behaviour, not
a Janus regression.
