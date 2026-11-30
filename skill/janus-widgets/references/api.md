# Janus ui API

All methods are available on the `ui` object passed to a widget script. Read [errors.md](errors.md) for the error codes.

## `ui.context`

| Field | Meaning |
| --- | --- |
| `widget` | Widget id, or `"inline"` for an inline block. |
| `sourcePath` | Path of the note containing the block. |
| `config` | Frozen object of the block's `key: value` lines. |

## `ui.vault`

Paths are vault-relative and use `/`. Paths with `..`, hidden folders (`.obsidian`, `.trash`, …) and colons are rejected.

| Method | Result |
| --- | --- |
| `listNotes(folder = "", options?)` | `[{ path, name, frontmatter, date? }]` for Markdown files. |
| `listFiles(folder = "", options?)` | `[{ path, name, extension, size, mtime }]`. |
| `read(path)` | Text content. Only extensions from the read list. |
| `readMany(paths)` | `[{ path, content }]`, maximum 200 paths. |
| `readJSON(path)` | Parsed JSON. |
| `stat(path)` | `{ exists, path, type, size?, mtime?, ctime?, extension? }`, or `null`. |
| `exists(path)` | `true` or `false`. |
| `create(path, content)` | `{ path, mtime, created: true }`; fails if the file exists. |
| `write(path, content, options?)` | `{ path, mtime, created }`; creates or overwrites. |
| `append(path, text)` | `{ path, mtime, created }`. |
| `prepend(path, text)` | `{ path, mtime, created }`. |
| `createFolder(path)` | `{ path }`; creates intermediate folders. |
| `move(path, newPath)` | `{ path, oldPath }`; updates internal links. |
| `delete(path)` | `true`; moves to the trash. |
| `writeJSON(path, value, options?)` | Like `write`, with `JSON.stringify(value, null, 2)`. |

`options.recursive` defaults to `true`. With `false`, only direct children of the folder are returned.

`options.fields` limits returned frontmatter to those keys:

```js
await ui.vault.listNotes("journal", { fields: ["date", "start", "stop"] });
```

`options.from` and `options.to` (`YYYY-MM-DD`) filter on `options.dateField` (default `date`) or, if that is missing, on a `DD-MM-YYYY` file name.

### Safe overwrite

```js
const info = await ui.vault.stat("Janus/data/state.json");
await ui.vault.write("Janus/data/state.json", next, {
  expectedMtime: info ? info.mtime : null
});
```

If the `mtime` does not match, the write fails with `CONFLICT`. Without `expectedMtime`, `write` overwrites without checking.

## `ui.frontmatter`

```js
const fm = await ui.frontmatter.get();                    // current note
const fm = await ui.frontmatter.get("journal/11-11-2026.md");

await ui.frontmatter.update("journal/11-11-2026.md", {
  start: "07:30",
  stop: "16:00",
  absent: null                                            // null deletes the property
});
```

`update` uses Obsidian's `processFrontMatter`, so YAML stays intact. Omitting the path targets the note containing the block.

## `ui.block`

```js
await ui.block.setConfig({ title: "Root cause", number: 2 });
await ui.block.setConfig({ subtitle: null });             // null removes the line
```

`setConfig(patch)` writes `key: value` lines into the current block, preserves the rest of the block and the note's line endings, and updates `ui.context.config` in place. Janus keeps the mounted widget alive across this write, so its DOM and focus survive and `script.js` does not run again. Values may be text, numbers or booleans; `null` removes a key.

It works for named widgets and inline blocks with an `@config` section. Inline blocks without `@config` return `CONFIG_UNSUPPORTED`; a missing block returns `BLOCK_NOT_FOUND`; a block without an editor returns `BLOCK_EDIT_UNAVAILABLE`.

## `ui.navigation`

```js
await ui.navigation.open("journal/12-11-2026.md");
await ui.navigation.open("journal/12-11-2026.md", { newPane: true });
```

Markdown notes only.

## `ui.dates`

```js
const today = ui.dates.today(); // "2026-11-11", local time
```

## `ui.events`

```js
const off = ui.events.on("modify", payload => {
  console.log(payload.path);
});

off(); // stop listening
```

| Event | Payload |
| --- | --- |
| `modify` | `{ path }` |
| `create` | `{ path }` |
| `delete` | `{ path }` |
| `rename` | `{ path, oldPath }` |
| `metadata` | `{ path }` (frontmatter/cache may have changed) |

`on` returns an unsubscribe function. The plugin cleans up subscriptions when the widget is re-rendered. Debounce refresh actions because Obsidian may send several events quickly.

## `ui.state`

Temporary storage that survives a re-render of the note:

```js
const saved = await ui.state.get("collapsed"); // value or null
await ui.state.set("collapsed", true);
await ui.state.delete("collapsed");
await ui.state.clear();
```

- Lives in plugin memory, not the vault.
- Maximum 64 KB per value and 300 keys in total.
- Scoped to the same note plus the same code block content.
- Disappears when the plugin reloads.
- Use it for UI state (open/closed, selected tab), not persistent data. Write persistent data to a note or `Janus/data/*.json`.

## `ui.ui`

```js
await ui.ui.notify("Saved");
const ok = await ui.ui.confirm("Move this note to the trash?");
ui.ui.resize(320); // compatibility no-op; the widget grows automatically
```

- `notify(message)` shows an Obsidian notice.
- `confirm(message)` shows a modal confirmation and returns `true`/`false`.
- `resize(height)` no longer has an effect.

## `ui.onUnload`

```js
ui.onUnload(() => clearInterval(timer));
```

Registers a callback when the widget disappears or is re-rendered. Use it for timers, fetch aborts and global listeners. It returns an unsubscribe function.

## Write policy

These settings restrict writes made **through the `ui` API**. They are not a security boundary; widget code can use `app` directly.

- **Write folders** — empty means the whole vault, except hidden folders.
- **Writable extensions** — default `md,txt,json,csv,tsv,yaml,yml`.
- **Max. write size** — 1–10240 KB per write action, default 512 KB.
- **Confirm delete** — default on; the plugin asks even if the widget does not.
- **Reset to defaults**.

Deleting always moves to the trash (system trash, with Obsidian's `.trash` as fallback).

## Errors

Error messages start with a code, for example `PATH_INVALID: ...`. See [errors.md](errors.md) for every code and recovery.
