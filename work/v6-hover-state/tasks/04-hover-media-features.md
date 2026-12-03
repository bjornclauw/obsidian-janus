---
title: Keep compact hover media features intact
status: done
created: 2026-12-03
review_status: reviewed
last_reviewed: 2026-12-03
---

# Keep compact hover media features intact

## Goal

Stop the CSS rewrite from turning `@media(hover:hover)` and
`@media(any-hover:hover)` into invalid media features while still rewriting
selector `:hover` pseudo-classes.

## Changes

- [x] Match the media-feature value before the selector `:hover` in
      `rewriteHoverSelectors` and leave it unchanged.
- [x] Keep `@media (hover: hover)` and `@media(any-hover:hover)` working.
- [x] Add unit coverage for compact hover and any-hover media features.

## Acceptance checks

- [x] `npm test` passes (80/80).
- [x] `npm run test:browser` passes (62/62).

## Results

2026-12-03: the selector rewrite now skips `(hover: hover)` and
`(any-hover: hover)` feature values. A widget with compact media queries keeps
its media block, and selector `:hover` still becomes
`:is(:hover, .janus-hover)`.
