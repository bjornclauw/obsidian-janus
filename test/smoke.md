# Manual smoke test

These checks need a real Obsidian window and are not run by `npm test`. Run them on desktop and, before a release, on mobile.

1. **Install** — enable Janus and click **Create folders**. `Janus/widgets` and `Janus/data` exist.
2. **Inline block** — an `@inline` block renders HTML, CSS and a script; the script receives `janus`, `root`, `host`, `document`, `window`.
3. **Named widget** — `weather` renders from `Janus/widgets/weather/` and appears in the picker with its title, description and icon.
4. **Config** — `janus.block.setConfig` updates a key, the block re-renders once, and the loading shell keeps its height. A multiline value round-trips: the block shows `@json "..."` and the widget receives the newlines.
5. **Relative assets** — a widget using `./assets/<file>.js` loads it after copying the whole widget folder to a vault with a custom root.
6. **Metadata** — tags, aliases, headings, links and backlinks return values from Obsidian's cache.
7. **Attachments** — `janus.vault.getResourcePath` produces a URL that displays a local image.
8. **Safe edits** — `janus.vault.process` changes a note; `append` with a stale `expectedMtime` returns `CONFLICT`.
9. **Filtered events** — a handler with `{ folder: "journal" }` only fires for that folder.
10. **Notifications** — `janus.notify` and `janus.confirm` work; the old nested `ui.ui` namespace and `resize` are gone.
11. **Print / PDF** — widget content prints, the header and picker do not, and `.janus-no-print` controls are omitted.
12. **Theme** — buttons, inputs and text follow light, dark and one custom theme.
13. **Mobile** — open the note, render a widget, scroll, and open the picker.
14. **Catalog** — when it exists: enable it, browse categories, install a reviewed widget into the configured root, and confirm the block receives the id.
15. **Floating layers** — a `role="menu"` closes on scroll and Escape; a `role="dialog"` stays open on scroll and closes on Escape or an outside click; a `popover` is left to the browser.

Record the Obsidian version and platform with any failure.
