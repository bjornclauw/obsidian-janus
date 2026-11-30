# Error codes

Errors from the `ui` API start with a code and a colon:

```text
NOT_FOUND: journal/2026-11-11.md
```

Catch the error and show a useful message:

```js
try {
  await ui.vault.write("Janus/data/state.json", text);
} catch (error) {
  await ui.ui.notify(`Could not save: ${error.message}`);
}
```

Do not swallow errors silently. If a failure is expected, show the code and the next step.

## Path errors

| Code | Meaning | Recovery |
| --- | --- | --- |
| `PATH_INVALID` | Path is empty, malformed or not a string. | Use a vault-relative path with `/`. |
| `PATH_ESCAPE` | Path contains `..` or leaves the vault. | Use a path inside the vault. |
| `PATH_HIDDEN` | Path is in a hidden folder such as `.obsidian`. | Use a visible folder. |
| `PATH_CONFLICT` | A file and folder collide at the same path. | Choose another path. |
| `PATH_IS_FOLDER` | A file operation received a folder path. | Target a file, not a folder. |

## File and write errors

| Code | Meaning | Recovery |
| --- | --- | --- |
| `NOT_FOUND` | File or folder does not exist. | Check the path or create it first. |
| `ALREADY_EXISTS` | `create` found an existing file. | Use `write` or choose a new path. |
| `EXTENSION_INVALID` | File has no valid extension. | Add a supported extension. |
| `READ_EXTENSION_DENIED` | Read extension is not allowed by settings. | Change the setting or use an allowed type. |
| `WRITE_EXTENSION_DENIED` | Write extension is not allowed by settings. | Change the setting or use an allowed type. |
| `WRITE_FOLDER_DENIED` | Write path is outside the allowed write folders. | Change the setting or target an allowed folder. |
| `WRITE_POLICY_INVALID` | Write policy settings are invalid. | Fix the settings tab. |
| `WRITE_TOO_LARGE` | Content exceeds the maximum write size. | Reduce the content or raise the limit. |
| `CONFLICT` | `expectedMtime` did not match the current file. | Re-read the file and retry with the new mtime. |
| `CANCELLED` | The user cancelled a confirmation. | Stop the action or ask again. |

## Argument and option errors

| Code | Meaning | Recovery |
| --- | --- | --- |
| `ARGS_INVALID` | A method argument has the wrong type or range. | Check the signature in [api.md](api.md). |
| `OPTIONS_INVALID` | An options object is malformed. | Use only the documented options. |

## Event, state and JSON errors

| Code | Meaning | Recovery |
| --- | --- | --- |
| `EVENT_INVALID` | Unknown event name. | Use `modify`, `create`, `delete`, `rename` or `metadata`. |
| `EVENT_HANDLER_INVALID` | Event handler is not a function. | Pass a function. |
| `STATE_KEY_INVALID` | State key is invalid. | Use a non-empty string key. |
| `STATE_VALUE_INVALID` | State value is not supported. | Use a JSON-serializable value. |
| `STATE_VALUE_TOO_LARGE` | State value exceeds 64 KB. | Store a smaller value or use a file. |
| `JSON_INVALID` | JSON could not be parsed or serialized. | Validate the content before reading or writing. |

## Widget and block errors

| Code | Meaning | Recovery |
| --- | --- | --- |
| `WIDGET_FILE_MISSING` | A widget folder is missing `index.html`, `style.css` or `script.js`. | Create all three files. |
| `CONFIG_UNSUPPORTED` | `ui.block.setConfig` was used on an inline block without `@config`. | Add `@config` or use a named widget. |
| `BLOCK_NOT_FOUND` | The renderer could not locate the block in the note. | Check the block and try again from Live Preview. |
| `BLOCK_EDIT_UNAVAILABLE` | No block editor is available for this block. | Edit the note source directly. |

## Asset errors

| Code | Meaning | Recovery |
| --- | --- | --- |
| `ASSET_PATH_INVALID` | Asset path is empty, absolute or malformed. | Use a vault-relative path. |
| `ASSET_REMOTE_UNSUPPORTED` | Asset uses an `http(s)` or protocol URL. | Vendor the file into the vault. |
| `ASSET_MODULE_UNSUPPORTED` | Asset is an ES module. | Use a classic script. |
| `ASSET_EXTENSION_INVALID` | Asset is not `.js` or `.css` as expected. | Use the matching extension. |
| `ASSET_NOT_FOUND` | Asset file does not exist. | Check the path in the vault. |
| `ASSET_DISABLED` | Local assets are disabled in settings. | Enable **Allow local assets**. |
