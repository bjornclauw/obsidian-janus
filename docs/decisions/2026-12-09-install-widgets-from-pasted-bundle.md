---
title: Install widgets from a pasted bundle, never from the network
summary: Janus installs a widget from JSON text the user pastes, after a preview; it does not download or update widgets
status: accepted
review_status: unreviewed
created: 2026-12-09
last_reviewed: 2026-12-09
---

# Install widgets from a pasted bundle

## Choice

**Janus: install widget** opens a modal with a text box. The user pastes a bundle (`{"janusWidget": 1, "id", "version", "files": {...}}`) copied from the catalogue or elsewhere. Janus validates it, shows the id, version, files, size and whether it runs code, then writes the files under the widgets folder. Replacing an existing widget needs an explicit toggle and moves the old folder to the trash.

Accepted files: `index.html`, `style.css`, `script.js`, `index.openui`, `widget.json`, and flat `assets/*.js|css`. At most 40 files and 400 KB. Ids follow the widget id rule. Paths with `..`, folders or other names are refused.

## Reason

Obsidian's plugin policies forbid plugins that install or update themselves, and fetching code at run time that the plugin then executes is the pattern reviewers reject. A paste is a user action on a source the user chose, and Janus makes no network request. The preview keeps the install honest, and the existing JavaScript permission still gates execution.

## Consequences

- No in-app catalogue browser, no update check, no download. The catalogue site generates the bundle (a **Copy for Janus** button).
- A fetch-and-install flow stays out of scope. If it is ever wanted, it needs its own decision and a reviewer-safe design.
- Updating a widget means pasting a newer bundle and choosing Replace.
- Binary assets (images) are not part of bundles. Widgets reference them from the vault or use classic `.js`/`.css` assets.
