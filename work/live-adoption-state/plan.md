---
title: Preserve interaction state across live adoption
summary: Keep focus, caret, selection and inner scroll when a widget's own config write moves it into the re-rendered block, and assert it in the browser suite
status: done
review_status: reviewed
created: 2026-12-02
last_reviewed: 2026-12-03
---

# Preserve interaction state across live adoption

## Goal

A widget's own `janus.block.setConfig` write already keeps the live host and does not run
`script.js` again. It still loses focus, caret, selection and the scroll position of elements
inside the widget. Make that state survive the move and cover it with the browser harness, so
the claim is tested rather than assumed.

## Current behavior

- `writeOwnConfig` records the expected block signature before the note write lands.
- The old block is removed by Obsidian; in the v1 baseline the host was detached before `attach`
  placed it in the new container with `append()`. v2 moved this to `moveHost`
  (`src/preserve.ts:358`), which prefers `moveBefore` when both nodes are connected.
- Detaching the host loses focus and selection inside its Shadow DOM and resets inner
  `scrollTop`. The browser suite's dialog check passes only because dialogs are portalled
  outside the host.
- External edits, config-editor writes and frontmatter writes still remount normally.

## Desired behavior

- A widget's own write keeps the same host and does not rerun `script.js`.
- The focused element, caret/selection and inner scroll offsets are restored after the host is
  placed in the new container.
- `Element.moveBefore()` is used when both the host and the new container are connected; the
  append + restore path is the fallback.
- Focus is never stolen from a deliberate focus change made during the gap.
- External edits, config-editor writes and block-source edits still remount.
- The browser suite fails if focus, selection or scroll is lost on the next regression.

## Tasks

- [x] [Task 01: Add browser checks for focus, selection and scroll](tasks/01-browser-state-checks.md)
- [x] [Task 02: Preserve interaction state across the move](tasks/02-preserve-interaction-state.md)
- [x] [Task 03: Update the decision and regenerate the evidence](tasks/03-docs-and-review.md)

## Acceptance checks

- [x] `stateDuringSave` failed before the fix (focus lost, scroll 0) and passes in every render order after it.
- [x] Same host, one host and `scriptRuns === 0` for the widget's own write.
- [x] Focus, caret/selection and inner scroll survive the save.
- [x] Atomic and detached render orders still show no empty frame or height jump.
- [x] External edit still remounts and runs the script once.
- [x] `npm test` and `npm run test:browser` pass.
- [x] The decision note describes what is actually preserved.

## Testing notes

- Use the existing `test/browser` harness and frozen vertical-cards fixture.
- Add a non-portalled input and a scroll container to the widget's Shadow DOM after mount.
- Trigger the save with the same ArrowRight-on-handle path used by the other scenarios.
- Run all four render orders; the old-first layout gap is a separate, known limitation.

## Implementation notes

- Capture the deep active element, input selection range and scroll offsets before the write,
  and attach the snapshot to that `PendingWrite`.
- Restore after the host is placed, not before. Use `focus({ preventScroll: true })`, then the
  selection and scroll.
- Only restore focus if the captured element is still in the host's Shadow DOM and the current
  focus is `body` or the host; otherwise treat the focus change as deliberate.
- Feature-detect `moveBefore`; it throws when either node is disconnected. Keep `append()` as
  the fallback.
- Contenteditable range restoration is best-effort; cover inputs and textareas first.

## Decisions

- No new product decision. This completes the accepted behaviour in
  `docs/decisions/2026-12-02-keep-widget-mounted-after-its-own-write.md`.

## Documents to check

- `docs/decisions/2026-12-02-keep-widget-mounted-after-its-own-write.md`: replace "focus and
  scroll survive" with the actual restore behaviour and the old-first caveat.
- `research/2026-12-02-live-dom-adoption.md`: update the gaps and options after the fix.
- `research/2026-12-01-card-inline-editing.md`: the 2026-12-02 correction can note that Janus
  restores focus and caret.
- `test/browser/README.md`: mention the new state scenario.
- `README.md`: the config bullet should say focus and scroll are restored.
- `DESIGN.md`: the loading-shell note should not claim the block never moves.

## Out of scope

- The fixed parking-layer approach that keeps the host connected for the whole gap.
- Preventing the old-first/unload-first layout collapse; that depends on Obsidian's render
  order, not on the move itself.
- Preserving animations, iframes, media or drag state.
- Adoption across two panes of the same note.

## Comments

- 2026-12-02 Implemented on `improvement/live-adoption-state`. The new `stateDuringSave` scenario failed before the restore (`focus lost; scroll 0`) and passes in all four render orders. `npm test` 76/76; `npm run test:browser` 24/24. Atomic and detached show no empty frame or height jump in the existing scenarios; old-first and unload-first still show 1-5 empty frames (known layout gap). The decision note is `needs-review`.
- 2026-12-03 Later v2/v5/v6 work extended the suite; current counts are `npm test` 80/80 and `npm run test:browser` 62/62.
