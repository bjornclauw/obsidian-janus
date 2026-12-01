---
title: Keep widget assets inside the widget folder
summary: Remove the shared lib folder and the legacy root fallback; named widgets use ./assets and inline blocks use vault-relative paths
status: accepted
review_status: reviewed
created: 2026-12-01
last_reviewed: 2026-12-01
---

# Keep widget assets inside the widget folder

## Choice

A named widget keeps its local classic `.js` and `.css` files in its own `assets/` folder and references them with `./assets/...`. The widget folder is self-contained.

Inline blocks have no folder of their own. They may load vault-local classic assets by vault-relative path. There is no shared `lib` folder and no documented convention for one.

The vault root is always the folder configured in **Settings → Janus → Vault folder**, default `Janus`. The plugin no longer detects or falls back to a legacy folder.

Existing `lib` folders and files are not deleted. The asset resolver still accepts vault-relative paths, so an advanced inline block can keep using them, but the catalogue and widget docs do not.

## Reason

- A widget that depends on `<root>/lib/...` is not portable across the configured root or a catalogue install.
- The catalogue hashes and reviews the files in the widget folder. A shared file outside that set is outside the reviewed version.
- Deleting or updating a widget is atomic: one folder in, one folder out, with no orphaned shared files and no cross-widget breakage.
- Duplicating a small classic script or stylesheet across a few widgets costs less than the coupling and review gap of a shared folder.

## Alternatives

- **Keep the shared `lib` folder.** Rejected: it breaks portability and the per-version review hash, and it makes delete/update less predictable.
- **Add global modules now.** Deferred. If sharing becomes common, add declared dependencies with a version and hash, not a mutable folder.
- **Keep the legacy root fallback.** Rejected: the old folder name was a test convention, not a product path, and it made the configured root ambiguous.

## Consequences

- **Create folders** creates `widgets` and `data`, not `lib`.
- The settings hint, docs, examples and agent skills use `./assets` for named widgets and vault-relative paths for inline blocks.
- A widget that still references a shared folder must move those files into its own `assets/`. There is no automatic migration.
- The catalogue validation already requires `./` assets inside a widget folder.

Decided 2026-12-01 while aligning the plugin with the catalogue install model.
