---
title: Use Janus as the default vault folder
summary: User content lives in one configurable root, Janus by default, with widgets and data; the legacy fallback and lib folder were removed
status: accepted
review_status: reviewed
created: 2026-11-29
last_reviewed: 2026-12-01
---

# Use Janus as the default vault folder

## Choice

User content lives in one visible vault root, `Janus` by default, with `widgets/` and `data/`. The root is configurable in **Settings → Janus → Vault folder**. **Create folders** creates both; the first **Save as widget** creates `widgets` when needed.

Plugin settings remain in `.obsidian/plugins/janus/data.json`. Widgets and their assets are user content in the vault, not in the plugin folder.

The legacy folder fallback and the shared `lib` convention were removed on 2026-12-01; see [Keep widget assets inside the widget folder](2026-12-01-widget-local-assets.md).

## Reason

Widgets are user content: visible, editable and syncable. `Janus` is clear and matches the product. A visible folder lets users inspect, back up and share widgets. `.obsidian` is often excluded from sync and is not the place for user-authored content.

One root keeps `widgets` and `data` together and makes the setting a single path.

## Alternatives

- Store widgets under `.obsidian/plugins/janus/`: hidden by default, often excluded from sync, and mixed with plugin code and settings.
- Use a hidden `.janus` folder: hides by default but changes visibility, search and sync behavior for user content.
- Configure `widgets` and `data` separately: more settings for no practical gain; one root covers the convention.
- No default folder: every widget save would ask for a path.

## Consequences

- The picker, save-as-widget, **Show widget folder**, config editor and agent skill use the configured root.
- `data` is a convention. The plugin creates it on request, not on load.
- Docs and the agent skill use `Janus` by default and the configured root when it differs.
- Hiding the folder in the File explorer is a separate opt-in decision.

Decided 2026-11-29 while adding the vault-root setting.
