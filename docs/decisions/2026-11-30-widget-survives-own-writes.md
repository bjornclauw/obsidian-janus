---
title: Keep a widget mounted across its own writes
summary: Janus carries the existing Shadow DOM into the re-render caused by the widget's own writes, so its DOM, focus and state survive
status: superseded
superseded_by: 2026-11-30-static-block-config-and-normal-render-lifecycle.md
review_status: reviewed
created: 2026-11-30
last_reviewed: 2026-11-30
---

# Keep a widget mounted across its own writes

> Superseded on 2026-11-30 by [Static block config and normal render lifecycle](2026-11-30-static-block-config-and-normal-render-lifecycle.md). Host adoption has been removed.
>
> **Update 2026-12-02:** host adoption is back for one case: the widget's own `janus.block.setConfig` write. It matches the exact block that write produces and does not cover frontmatter or vault writes; see [Keep a widget mounted after its own config write](2026-12-02-keep-widget-mounted-after-its-own-write.md).

## Choice

A widget can write to the note it lives in. Those writes stay as they are: `ui.block.setConfig`, `ui.frontmatter.update`, and `ui.vault.write`, `append`, `prepend` and `writeJSON` still validate, edit the note and return. The note remains the source of truth.

What changes is the re-render that follows. Janus remembers each mounted widget by document and block line. When the widget writes to its own note, the renderer expects the next render of that block and re-attaches the **same Shadow DOM host** to the new block element. The script does not run again; the widget's DOM, timers, listeners, focus and internal state stay alive. `ui.context.config` is updated in place.

Adoption only happens when the new source has the same block body: the same widget id for a named widget, or the same inline body. It is skipped when the widget files (`index.html`, `style.css`, `script.js`) or the Janus settings changed since the widget was mounted. Any other edit, a different widget, a missing section or a failed mount falls back to the normal remount.

The config editor's writes and every other note edit still remount the widget.

## Reason

Widget state is stored in the note: config lines, frontmatter and note text. Writing it edits the note, and Obsidian then replaces the rendered section. Without help, every widget that saves anything flickers: the DOM is destroyed, the script restarts, charts and focus reset, and async widgets paint blank until their data arrives. That pushes authors to move UI preferences into `localStorage`, guard against the echo of their own writes and prime caches, which is boilerplate and hides state the block is supposed to describe.

Reusing the mounted host removes the teardown for the writes Janus can identify. It needs no new API, no new config syntax and no migration: the write calls look and behave the same for users and agents.

## Alternatives

- Tell widgets to keep UI preferences in `localStorage`: removes some writes, but moves state out of the document and leaves frontmatter and config writes bouncing.
- Delay or batch note writes until the widget unloads: no flicker during use, but the note goes stale, other views miss the change, and a crash loses values.
- Rebuild from a widget-owned cache: reduces the blank period but not the teardown; focus, scroll and open panels still reset.
- Suppress Obsidian's re-render: not possible through a public API; the note change always invalidates the section.
- Do nothing: the current behavior, with a documented rule that every self-write must assume the DOM dies.

## Consequences

- The DOM survives a widget's own writes to its note. A widget that displays changed data must still update itself or read the new values; its script does not rerun.
- Other writes, config-editor changes, block edits, view switches, widget file edits and plugin reloads still rebuild the widget.
- The note is written immediately, so other views and tools see the new value without delay.
- A pending adoption is dropped after three seconds, and an unmounted host is cleaned after two seconds, so a write with no re-render cannot leak the widget.
- `ui.state` is keyed by note, block line and block body, not by config. A self-write keeps state; two identical blocks in one note no longer share state.
- `ui.onUnload` runs when the widget finally unmounts, not on its own write.
- The block header and its actions are recreated on the new block; the widget content is not.
- If the host cannot be adopted, the normal mount path runs, so the feature degrades to the old behavior rather than failing.
- Adoption is skipped when the same note is shown in two markdown views, because the renderer cannot tell which pane a code block belongs to while the block is detached. The widget remounts there instead of risking a host moved into the wrong pane.
- Editing `script.js`, `style.css` or `index.html` invalidates the stored instance, so the next render runs the new code instead of reusing the old widget.

Decided 2026-11-30 after a widget lost its DOM and focus on every config save.
