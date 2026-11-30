---
title: Keep the mounted widget alive across a config write
summary: ui.block.setConfig still writes the note, but Janus carries the existing Shadow DOM into the re-render so its DOM, focus and state survive
status: accepted
review_status: needs-review
created: 2026-11-30
---

# Keep the mounted widget alive across a config write

## Choice

`ui.block.setConfig` keeps its behavior: it validates the patch, rewrites the `key: value` lines in the note and returns. The note is still the source of truth.

What changes is the re-render that follows. Janus remembers each mounted widget by document and block line. When a widget writes its own config, the renderer expects the next render of that block and re-attaches the **same Shadow DOM host** to the new block element. The script does not run again; the widget's DOM, timers, listeners, focus and internal state stay alive. The live `ui.context.config` object is updated in place.

Adoption only happens when the new source has the same block body: the same widget id for a named widget, or the same inline body. Any other edit, a different widget, a missing section or a failed mount falls back to the normal remount.

The config editor's writes and every other note edit still remount the widget.

## Reason

Config lines live in the note, so changing them edits the note. Obsidian then considers the rendered section stale and replaces it. Without help, every widget that stores a value in its own block flickers: the DOM is destroyed, the script restarts, charts and focus reset, and async widgets paint blank until their data arrives. That pushes authors to move UI preferences into `localStorage` and to hand-cache data, which is boilerplate and hides state the block is supposed to describe.

Reusing the mounted host removes the teardown for the one case Janus controls. It needs no new API, no new config syntax and no migration: `setConfig` looks and behaves the same for users and agents.

## Alternatives

- Tell widgets to keep UI preferences in `localStorage`: removes writes, but moves state out of the document and leaves the config path unreliable for widgets that legitimately store values there.
- Delay or batch note writes until the widget unloads: no flicker during use, but the note goes stale, other views miss the change, and a crash loses values.
- Rebuild from a widget-owned cache: reduces the blank period but not the teardown; focus, scroll and open panels still reset.
- Suppress Obsidian's re-render: not possible through a public API; the note change always invalidates the section.
- Do nothing: the current behavior, with a documented rule that config writes must assume the DOM dies.

## Consequences

- The DOM survives a widget's own `setConfig`; a widget that renders config values must still read them or update itself, because its script does not rerun.
- Other writes, config-editor changes, block edits, view switches and plugin reloads still rebuild the widget.
- The note is written immediately, so other views and tools see the new value without delay.
- A pending adoption is dropped after three seconds, and an unmounted host is cleaned after two seconds, so a write with no re-render cannot leak the widget.
- `ui.state` is keyed by note, block line and block body, not by config. A config write keeps state; two identical blocks in one note no longer share state.
- `ui.onUnload` runs when the widget finally unmounts, not on its own config write.
- The block header and its actions are recreated on the new block; the widget content is not.
- If the host cannot be adopted, the normal mount path runs, so the feature degrades to the old behavior rather than failing.

Decided 2026-11-30 after a widget lost its DOM and focus on every config save.
