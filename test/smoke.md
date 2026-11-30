# Manual smoke test

These checks need a real Obsidian window and are not run by `npm test`. Run them on desktop and, before a release, on mobile.

1. **Install** — enable Janus and click **Create folders**. `Janus/widgets`, `Janus/lib` and `Janus/data` exist.
2. **Inline block** — an `@inline` block renders HTML, CSS and a script; the script receives `ui`, `root`, `host`, `document`, `window`.
3. **Named widget** — `weather` renders from `Janus/widgets/weather/` and appears in the picker with its title, description and icon.
4. **Config** — `ui.block.setConfig` updates a key, the block re-renders once, and the loading shell keeps its height.
5. **Relative assets** — a widget using `./assets/<file>.js` loads it after copying the whole widget folder to a `_UI` vault or a custom root.
6. **Metadata** — tags, aliases, headings, links and backlinks return values from Obsidian's cache.
7. **Attachments** — `ui.vault.getResourcePath` produces a URL that displays a local image.
8. **Safe edits** — `ui.vault.process` changes a note; `append` with a stale `expectedMtime` returns `CONFLICT`.
9. **Filtered events** — a handler with `{ folder: "journal" }` only fires for that folder.
10. **Notifications** — `ui.notify` and `ui.confirm` work; `ui.ui` and `ui.ui.resize` are gone.
11. **Print / PDF** — widget content prints, the header and picker do not, and `.janus-no-print` controls are omitted.
12. **Theme** — buttons, inputs and text follow light, dark and one custom theme.
13. **Mobile** — open the note, render a widget, scroll, and open the picker.
14. **Catalog** — when it exists: enable it, browse categories, install a reviewed widget into the configured root, and confirm the block receives the id.

Record the Obsidian version and platform with any failure.
