---
title: Keep a widget mounted after its own config write
summary: When a widget writes its own block config, Janus moves the live widget into the re-rendered block instead of mounting a copy; the script does not run again
status: accepted
review_status: reviewed
last_reviewed: 2026-12-02
created: 2026-12-02
supersedes_in_part: 2026-11-30-static-block-config-and-normal-render-lifecycle.md
---

# Keep a widget mounted after its own config write

## Choice

`janus.block.setConfig` called by a widget keeps that widget alive across the note rewrite it causes.

1. Before the write lands, Janus records the block the write will produce, as a canonical signature (`blockSignature`: mode, widget or content, parsed config; whitespace, line endings and key order do not matter).
2. When Obsidian renders a block with the same state key and a recorded signature, Janus moves the existing Shadow DOM host into the new container and updates `janus.context.config` in place. `script.js` does not run again.
3. The widget's cleanup follows ownership, not the old container. If the old container is unloaded first, the widget is parked for at most 2.5 s; if no matching render arrives, it is cleaned up and the next render mounts normally.
4. The host is moved only once the new container is connected, and the old container keeps its height until it is removed, so the block is never empty and the note never shrinks.

Only the widget's own writes qualify. The config editor, edits to the block source and writes by other widgets still remount normally, because the running widget has not seen those values.

## Why

Obsidian owns the lifetime of the rendered block, and a rewrite destroys it. Widgets that store data in their block (the requirement) lost focus, open menus and dialogs, in-progress input and scroll position on every save, and each widget needed its own workaround. The cost belongs in the platform once.

The 2026-11-30 decision removed host adoption because it relied on timers, cooldowns and guessing which block was which. This design has none of those for correctness: the match is the exact expected block content, ownership is explicit, and the only timers are bounded janitors for a render that never arrives (a write in reading view, a closed note).

## Consequences

- Widgets need no changes. A widget that writes config already holds the new state in memory, so not re-running the script is correct.
- A widget that writes config values it does not hold in memory, and reads them only at startup, will not see them until the next real remount.
- With the same note open in two panes, either pane may receive the adopted widget; both end up showing current data.
- If Obsidian removes the old block and creates the new one far apart in time (over 2.5 s), the widget remounts. That is the previous behaviour.
- Block source edits and the config editor remount, as before.
