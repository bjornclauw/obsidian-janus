---
title: Plugin renamed to Janus
summary: The plugin (manifest id `janus`, name "Janus") replaces the "UI Bridge" naming; repo folder may still be `obsidian-bridge`.
status: accepted
review_status: reviewed
last_reviewed: 2026-11-11
created: 2026-11-11
---

# Plugin renamed to Janus

## Decision

The plugin is named **Janus** (manifest `id: "janus"`, name `"Janus"`), chosen by Bjorn on 2026-11-11 after considering Iris (taken by existing community plugins), Daedalus, Hephaestus, Portunus, Charon, and Eidolon.

Janus is the Roman god of doorways and transitions with two faces — fitting the two sides this plugin connects: the markdown note and the HTML/CSS/JavaScript widget rendered inside it.

## Consequences

- All `UiBridge*` identifiers, `ui-bridge-*` CSS classes, the `ui-bridge:` localStorage prefix, the command id, docs, and package names were renamed accordingly (0.6.0).
- Changing the manifest id makes Obsidian treat it as a new plugin: existing users' settings and saved widget state (weather location) reset.
- The GitHub repository is still named `obsidian-bridge`; renaming it there is a separate action.
- New names must follow Janus, not "UI Bridge".
