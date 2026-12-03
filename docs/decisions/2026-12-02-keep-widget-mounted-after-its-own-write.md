---
title: Keep a widget mounted after its own config write
summary: When a widget writes its own block config, Janus moves the live widget into the re-rendered block instead of mounting a copy, restores focus/selection/scroll when the detach lost them, and does not rerun the script
status: accepted
review_status: needs-review
last_reviewed: 2026-12-02
created: 2026-12-02
supersedes_in_part: 2026-11-30-static-block-config-and-normal-render-lifecycle.md
---

# Keep a widget mounted after its own config write

## Choice

`janus.block.setConfig` called by a widget keeps that widget alive across the note rewrite it causes.

1. Before the write lands, Janus records the block the write will produce, as a canonical signature (`blockSignature`: mode, widget or content, parsed config; whitespace, line endings and key order do not matter).
2. When Obsidian renders a block with the same state key and a recorded signature, Janus moves the existing Shadow DOM host into the new container and updates `janus.context.config` in place. `script.js` does not run again. It uses `Element.moveBefore()` when both nodes are connected; otherwise it appends the host and restores the focus, caret/selection and inner scroll captured before the write.
3. The widget's cleanup follows ownership, not the old container. If the old container is unloaded first, the widget is parked for at most 2.5 s; if no matching render arrives, it is cleaned up and the next render mounts normally.
4. The host is moved only once the new container is connected. While the old container is still in the document it keeps its height until removed, so the note does not shrink. If Obsidian removes the old block before rendering the new one, the note can collapse for that gap; the host is reattached when the new block renders.

Only the widget's own writes qualify. The config editor, edits to the block source and writes by other widgets still remount normally, because the running widget has not seen those values.

## Why

Obsidian owns the lifetime of the rendered block, and a rewrite destroys it. Widgets that store data in their block (the requirement) lost focus, open menus and dialogs, in-progress input and scroll position on every save, and each widget needed its own workaround. The cost belongs in the platform once.

The host move keeps the DOM and in-memory state. The detach that Obsidian performs before the move still drops focus, selection and inner scroll, so Janus captures those at write time and restores them after placement. That restore is best-effort: it does not recover keystrokes typed during the gap or state replaced by the widget itself.

The 2026-11-30 decision removed host adoption because it relied on timers, cooldowns and guessing which block was which. This design has none of those for correctness: the match is the exact expected block content, ownership is explicit, and the only timers are bounded janitors for a render that never arrives (a write in reading view, a closed note).

## Consequences

- Widgets need no changes. A widget that writes config already holds the new state in memory, so not re-running the script is correct.
- A widget that writes config values it does not hold in memory, and reads them only at startup, will not see them until the next real remount.
- With the same note open in two panes, either pane may receive the adopted widget; both end up showing current data.
- If Obsidian removes the old block and creates the new one far apart in time (over 2.5 s), the widget remounts. That is the previous behaviour.
- Focus, caret/selection and inner scroll are restored in every render order the browser harness simulates. A deliberate focus change during the gap wins; keystrokes entered during the gap are lost.
- Old-first and unload-first render orders can still show the note collapse for the gap between removing the old block and rendering the new one. That is Obsidian's render order, not the restore path.
- Block source edits, external edits, frontmatter writes and the config editor remount, as before; only a widget's own `setConfig` captures state.

## Deliberate leave

While a write is pending, a pointerdown outside the widget, Tab out of it, or focusout to another part of the note marks the snapshot as left. Focus and selection are not restored; the widget's own scroll offsets are still restored. A detach caused by the move itself does not count as a leave. This prevents a save from pulling focus back after the user has clicked away.

## Diagnostics

Set `localStorage.setItem("janus-trace", "1")` in the developer console to log the render order Obsidian actually uses. The console reports `old container unloaded` with whether the host was still in the document, `render arrived` with the time since the write and whether the old block was still present, and `moved` with `moveBefore`/`append` and the gap duration. A gap duration above zero means the block was gone long enough to show; a detached host at render with a zero gap was a same-task replacement. The trace is off by default and contains no widget data.

## Layout gap: open, not solved

When Obsidian removes the old block before rendering the new one, the block has no height until the new render attaches. In the browser simulation the content below the block jumps by roughly 100 px for 1 to 4 frames in old-first and unload-first. Holding the old container's height only helps while that container still exists; focus restoration does not affect the jump, and `moveBefore` cannot help once the host is detached.

Which order real Obsidian produces is not yet measured. Run with the trace on, use a widget that writes its config, and check `render arrived`. If a gap shows up, the next step is a placeholder that survives the re-render, or an explicit decision to accept the jump. The focus restore path is not a fix for this.
