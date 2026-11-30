---
title: Reuse the measured widget height for the loading shell
summary: Measure the rendered widget and reuse its last height when the block reloads; min-height in block config is only an override
status: accepted
review_status: reviewed
created: 2026-11-30
last_reviewed: 2026-11-30
---

# Reuse the measured widget height for the loading shell

## Choice

Every mounted widget is measured with a `ResizeObserver` on its shadow content. The last height is kept in memory per note path and block line (`sourcePath::lineStart`).

When a block loads, `createLoadingShell` applies that height to the skeleton if the block has no explicit `min-height`. An explicit `min-height` in the block config always wins. The height cache is not persisted.

The first render after a reload uses the CSS `4rem` minimum until the widget has rendered once.

## Reason

Asking authors or agents to estimate a pixel or rem height is guesswork. Too small and the note jumps when the widget appears; too large and the block keeps empty space. A measured height follows the actual content, theme, font size and note width.

The measurement is independent of the rejected host adoption: nothing is moved across a render, no lifecycle is overridden, and a failed measurement simply falls back to the skeleton default.

## Alternatives

- **Explicit `min-height` only.** Predictable, but every block needs a guess and it can be wrong after a theme or content change.
- **Persist heights in plugin data or the vault.** Survives reloads, but notes move, widths differ and stale heights keep wrong empty space; another file to sync and clean.
- **A `height` field in widget metadata.** A per-widget default, still a guess and wrong for different content sizes.
- **CSS `contain-intrinsic-size`.** Only helps with `content-visibility` and still needs an estimate.
- **Move the old host across the re-render.** Rejected in the static block config decision; a second lifecycle system for the same problem.

## Consequences

- The height is per session. The first render after a plugin or app reload uses the `4rem` default; after that, the measured height is reused.
- Two views of the same note share one height hint; the last measured view wins. Width-specific heights are not tracked.
- Moving a block to another line loses its hint; it is measured again on the next render.
- An async widget that clears its content during a fetch can still shrink; set `min-height` when its first frame must hold the final space.
- The observer is disconnected with the widget lifecycle; there is no new API, block key or skill rule.
- `min-height` stays an optional override and remains useful for deliberate floors.

Decided 2026-11-30 to remove the guess from the loading shell.
