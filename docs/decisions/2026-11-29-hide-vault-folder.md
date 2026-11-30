---
title: Hide the vault folder with an opt-in File explorer rule
summary: A setting hides the configured Janus folder row with scoped CSS; files stay searchable and usable
status: accepted
review_status: reviewed
created: 2026-11-29
last_reviewed: 2026-11-30
---

# Hide the vault folder with an opt-in File explorer rule

## Choice

**Settings → Janus → Hide the vault folder in the File explorer** is off by default. When on, the plugin injects one scoped style:

```css
.nav-folder:has(> .nav-folder-title[data-path="<configured root>"]) {
  display: none !important;
}
```

It hides only the configured root row in Obsidian's File explorer. Links, search, the picker and the widget files are unchanged. The style is removed when the setting is off or the plugin unloads.

## Reason

Obsidian has no public API to hide a visible folder in the File explorer. The alternatives change where the files live or hide them from other features. The user explicitly asked for a visibility option while keeping `Janus` as a visible vault path.

A single CSS rule is reversible, opt-in and does not move or rewrite files. It is the smallest change that meets the request.

## Alternatives

- A dot-prefixed folder such as `.janus`: hidden by Obsidian's normal rules, but changes the path and hides the folder from other searches and tools. It is not equivalent to a view toggle.
- Store under `.obsidian/plugins/janus/`: hidden, but mixes user content with plugin state and may be excluded from sync.
- Obsidian's **Excluded files**: affects search and graph, not the File explorer.
- Remove or hide the DOM row with JavaScript: more fragile and can break File explorer behavior.
- No option: simplest, but does not meet the requested workflow.

## Consequences

- This is an intentional, opt-in exception to the project rule against fragile DOM hiding.
- It relies on Obsidian's internal `.nav-folder` and `data-path` markup. An Obsidian update can stop the hiding; the setting then has no effect and can be turned off.
- It hides only the File explorer row. Search, quick switcher, links and the widget picker still find the files.
- The setting description states the markup dependency.
- If the selector stops working, update the rule or remove the option. No user data changes either way.

Decided 2026-11-29 at the user's request.
