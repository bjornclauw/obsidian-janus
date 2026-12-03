---
title: Review the v2 to v6 Janus changes
summary: The v2..v6 review, re-evaluation and follow-ups are complete; the compact hover media-query rewrite and the scrolled header test are fixed
type: handoff
status: done
created: 2026-12-03
---

# Review the v2 to v6 Janus changes

## What the user wants

Review the complete `improvement/live-adoption-state-v2..improvement/janus-v6` change set, find
anything that could regress unnoticed, and decide what to fix next. Do not add widget checks for
now. Do not commit or push without explicit approval.

## Completed

The review is done against:

- base `4b728e6` (`improvement/live-adoption-state-v2`)
- head `5574bf8` (`improvement/janus-v6`)
- clean working tree at the time of review

Verification:

- `npm test` — 79/79
- `npm run test:browser` — 62/62
- `npm run typecheck` — passed

No confirmed crash, data-loss or security bug was found. Review findings:

1. **High — held-header position and scroll offset are not asserted.** `headerDuringSave` records
   `headerLeft`/`headerTop` but only checks mode, container, opacity and final position. `samePosition`
   allows 1px. The test page uses `.cm-scroller { overflow: visible }`, so the real `scrollTop`
   branch is not exercised. A regression moving the header to the center could pass.
2. **Medium — per-header reveal listeners.** `keepChromeVisible` adds five document listeners and a
   2s timer per released header. Many simultaneous saves would scale listeners with header count.
3. **Medium — hover hit-testing on every scroll.** `HoverManager.onScroll` refreshes with
   `deepElementFromPoint` even when the pointer is not over a widget. The 100-widget scroll benchmark
   predates the hover manager and should be re-run.
4. **Low — possible context child accumulation.** `createChrome` calls `ctx.addChild`; `newChrome.discard`
   unloads but does not visibly remove the child from the context. Verify Obsidian's unload behavior.
5. **Low — `.janus-hover` on the light-DOM host** can collide with other plugins; tests only inspect
   shadow roots.
6. **Low — CSS rewrite is a raw text replacement**, not idempotent and can touch comments/strings.
7. **Low — native panels are not closed on window resize**; portalled states are.

## Important decisions and constraints

- v2 is the correct base; v4 parking is a dud and is not used.
- v5 reopens native layers and keeps the host unmoved where possible.
- The header hold lives in the editor scroller and must not be moved back to the body layer.
- Hover CSS is rewritten once at mount; widget source stays plain `:hover`.
- The real `.cm-scroller` snapshot confirmed `position: relative`, `scrollTop: 1424`, and the block’s
  removable `.cm-embed-block` offset parent.
- v2/v3 widget sources are vault-only; no widget checks for now.
- The v2 Style panel scroll fix is only in the vault.
- `</>` remains Obsidian-owned and out of scope.

## Relevant files

- Source: `src/renderer.ts`, `src/portal.ts`, `src/preserve.ts`, `src/hover.ts`
- Tests: `test/browser/run.mjs`, `test/browser/page.html`, `test/browser/obsidian-stub.js`,
  `test/main.test.js`
- Plans: [v5 native layers](../v5-native-layers/plan.md),
  [v6 hover state](../v6-hover-state/plan.md)
- Decision: [Native layers and portal scaling](../../docs/decisions/2026-12-03-native-layers-and-portal-scaling.md)
- Key commits: `c440300` header hold, `05585e8` hover controls, `5574bf8` review coverage

## Next useful action

Ask the user which review findings to fix. The recommended first two are:

1. Assert the held header rectangle and add a scrolled `.cm-scroller` fixture so the `scrollTop`
   formula is covered.
2. Share the reveal/visibility listener set per document, or skip the reveal hold when the header
   was not visible; then re-run the 100-widget scroll benchmark on v6.

After that, verify whether `MarkdownRenderChild.unload()` removes the discarded new-header child
from `ctx.children`.

## Re-evaluation (2026-12-03)

Picked up at `5574bf8`. Baseline still `npm test` 79/79, `npm run test:browser` 62/62, clean tree
apart from this note. Verified the seven findings against the source and with throwaway probes
(removed afterwards):

- **1 is a test gap, not a bug.** With a scrolled `.cm-scroller` (`overflow:auto`, `scrollTop` 200)
  and filler below the block, the held header matched its pre-save rectangle within 0 px in all
  five orders. Without filler below, old-first/unload-first fail because removing the block lets
  the editor clamp `scrollTop`; that is editor behaviour, not Janus.
- **2 is a minor scaling cost, not a bug.** Five `once` listeners and one 2 s timer per held
  header, cleared by the first pointer/scroll/wheel/key. A hundred simultaneous holds add 500
  listeners, which is cheap; each save also holds a header layer, a larger cost.
- **3 is not a bug.** 2,000 scroll dispatches took about 1.1 ms with 100 widgets, and real
  scrolling did one hit test per frame (about 0.5 ms/frame). One shared listener set, no
  per-widget multiplication.
- **4 is bounded, not a leak.** Each new render context holds one discarded header child plus the
  active children, and clears with the block. The context API has no remove method and
  `unload()` is idempotent; the manual unload is the available action.
- **5 is intentional.** The host class is needed for `:host(:hover)` after the rewrite; the name
  is namespaced, and no project CSS uses `.janus-hover` outside widget roots.
- **6 contains one real bug.** `rewriteHoverSelectors` turns compact `@media(hover:hover)` and
  `@media(any-hover:hover)` into invalid media features; Chromium drops the whole block. Comments
  and strings remain a low-risk limitation; the rewrite is applied once, so idempotency does not
  matter.
- **7 is by design.** Native popovers and dialogs are positioned by the browser; only fixed
  portalled layers go stale on resize, and those are closed.

Result: fixed the compact media-feature rewrite (finding 6) and added the scrolled header fixture
(finding 1) in `test/browser/run.mjs`; `npm test` 80/80 and `npm run test:browser` 62/62. All
review findings are now closed; no other code change was justified.

