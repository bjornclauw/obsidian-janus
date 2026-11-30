# Troubleshooting

## The widget does not render

- Confirm Janus is enabled in **Settings → Community plugins**.
- Confirm the block's first line is a valid widget id.
- Confirm `Janus/widgets/<id>/` contains all three files: `index.html`, `style.css`, `script.js`.
- Check the block's error badge and error box.
- Open the developer console for the full error.

## The picker is empty

- Confirm the vault has `Janus/widgets/`.
- Confirm each widget folder has all three files.
- Check the widget id: it must start with a letter or digit, then letters, digits, `_` or `-`, up to 48 characters.
- An invalid folder is skipped.

## The inline block does not run

- Confirm `@inline` is the first line and is spelled correctly.
- Confirm **Enable inline blocks** is on.
- Check the console for a script error.
- If the content contains triple backticks, use four or more backticks around the `ui` fence.

## A local asset is blocked

Check the path and extension:

- use a vault-relative path, not an absolute path or a remote URL;
- keep the file inside the vault;
- use a classic `.js` file or a `.css` file;
- do not use `type="module"` or ES modules;
- confirm **Allow local assets** is on;
- confirm the file exists at the path.

## `ui.block.setConfig` fails

- `CONFIG_UNSUPPORTED`: an inline block needs an `@config` section.
- `BLOCK_NOT_FOUND`: the plugin could not find the block in the note; try from Live Preview and check the block source.
- `BLOCK_EDIT_UNAVAILABLE`: edit the note source directly.

A successful `ui.block.setConfig` write re-renders the block, but Janus carries the mounted widget into the new element, so the widget does not restart. Other writes and manual config edits still rebuild it.

## Edit config is empty

The block has no `key: value` lines. Add an optional field, or use the widget's own controls. The editor shows block config only; widget-owned state is not part of it.

Existing keys are read-only and cannot be removed in the editor. Rename or remove a key in the block source.

## The header is missing

- The header exists only in Live Preview.
- Confirm the block does not have `chrome: none` in its config.
- Reading view and PDF always show the widget without the header.

## The widget still shows old code after an update

A note re-render does not reload plugin code. Toggle Janus off and on in Community plugins, or reload Obsidian. If only widget files changed, re-render the note.

## Frontmatter changes do not update the widget

A rendered block does not re-run when the Properties panel changes frontmatter. Subscribe to `metadata` and `modify` with a debounce; see [lifecycle.md](lifecycle.md).

## The widget re-renders in a loop

The widget is probably writing to its own note on every `modify` event. Compare values or debounce before writing, and do not respond to the event caused by your own write.

## A script fails with no visible error

Open the developer console. The block error box shows the message Janus caught; script errors inside the widget appear in the console, not always in the note.

## Security

If a widget came from outside your vault, review `script.js` and every local asset before running it. Janus widgets have full Obsidian privileges. See [security.md](security.md).
