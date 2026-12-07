---
title: Add a small note query and live refresh to the widget API
summary: janus.vault.query filters, sorts and pages notes, and janus.live refreshes on vault changes; both stay thin and unindexed
status: accepted
review_status: reviewed
created: 2026-12-07
last_reviewed: 2026-12-07
---

# Add a small note query and live refresh to the widget API

## Choice

The widget API gains two calls, as a compatible minor addition within API version 1:

- `janus.vault.query(folder, options)` filters notes by tag and frontmatter equality, sorts, and pages them, and returns `{rows, total}`. It runs over the notes `listNotes` returns.
- `janus.live(fn, options)` runs `fn` now and again, debounced and never overlapping, when notes change, and stops when the widget unloads.

OpenUI's `vault_notes` tool calls `janus.vault.query`, so both widget types behave the same.

## Reason

Both widget types need to read notes the same way. Without it every widget re-implements filter, sort and paging, and OpenUI and HTML widgets drift apart. The goal of replacing Dataview-style note lists needs this much.

## Boundary

This partly supersedes the rejection of "a query/search/task API" in [the widget API v1 decision](2026-12-01-widget-api-v1.md). It stays a small generic filter:

- no index, full-text search, joins, aggregation or expression language;
- no task or Markdown-structure API in the widget API; widgets use `janus.vault.process` for edits;
- the Markdown edit helpers (`replace`, task toggle, insert under heading) exist only as OpenUI tools, because OpenUI cannot pass a callback.

## Consequences

- Reads still go through `listNotes`, so read and write policies are unchanged.
- A query reads at most 20 frontmatter fields and returns at most 1000 rows.
- `api.json` needs no change; it tracks the API version and the plugin version.
- The docs and skills in the `janus-catalog` repository must describe `query` and `live`.
