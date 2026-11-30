---
title: Use Janus as the default vault folder
summary: New installs use Janus/widgets, Janus/lib and Janus/data; existing _UI vaults are detected and kept
status: accepted
review_status: reviewed
created: 2026-11-29
last_reviewed: 2026-11-30
---

# Use Janus as the default vault folder

## Choice

New installs use one visible vault root, `Janus`, with `widgets/`, `lib/` and `data/`. The root is configurable in **Settings → Janus → Vault folder**. **Create folders** creates all three; the first **Save as widget** creates `widgets` when needed.

Existing vaults with `_UI/widgets` are detected and stay on `_UI`, stored as the configured root, until the user changes it to `Janus`.

Plugin settings remain in `.obsidian/plugins/janus/data.json`. Widgets and their assets are user content in the vault, not in the plugin folder.

## Reason

Widgets are user content: visible, editable and syncable. `_UI` was a test name; `Janus` is clear and matches the product. A visible folder lets users inspect, back up and share widgets. `.obsidian` is often excluded from sync and is not the place for user-authored content.

One root keeps `widgets`, `lib` and `data` together and makes the setting a single path. Detecting `_UI/widgets` avoids breaking existing vaults without moving files silently.

## Alternatives

- Keep `_UI`: cryptic, test-oriented name and no clear product identity.
- Store widgets under `.obsidian/plugins/janus/`: hidden by default, often excluded from sync, and mixed with plugin code and settings.
- Use a hidden `.janus` folder: hides by default but changes visibility, search and sync behavior for user content.
- Configure `widgets`, `lib` and `data` separately: more settings for no practical gain; one root covers the convention.
- No default folder: every widget save would ask for a path.

## Consequences

- The picker, save-as-widget, **Show widget folder**, config editor and agent skill use the configured root.
- `_UI/widgets` remains a legacy fallback. A user can migrate by setting the folder to `Janus` and clicking **Create folders**, then moving widgets.
- `lib` and `data` are conventions. The plugin creates them on request, not on load.
- Docs and the agent skill use `Janus` by default and mention the legacy `_UI`.
- Hiding the folder in the File explorer is a separate opt-in decision.

Decided 2026-11-29 while adding the vault-root setting.
