---
title: Keep the three-file widget contract and warn on inline style or script
summary: Inline style and script inside a widget index.html are not executed; the block reports that they were ignored
status: accepted
review_status: reviewed
created: 2026-12-05
last_reviewed: 2026-12-05
---

# Keep the three-file widget contract and warn on inline style or script

## Choice

A named widget keeps the `index.html`, `style.css` and `script.js` contract. Inline `<style>` or
`<script>` content inside `index.html` is not executed; the block reports a visible warning that
it was ignored.

## Reason

One CSS and one JavaScript path keeps ordering and cleanup predictable. Supporting inline content
would add a second path that has to merge with `style.css` and `script.js`, and authors would not
know which source wins. A warning makes the limitation visible instead of silently dropping code.

## Consequences

- The widget asset resolver detects inline style or script content and surfaces a warning badge
  or message; it does not merge it into the rendered CSS or JavaScript.
- Inline blocks keep their existing support for inline style and script content.
- User-facing widget docs and tests should state the warning behavior.
