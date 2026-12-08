---
title: Block type is detected from the first line, markers stay optional
summary: A janus block that is not a valid widget id is inline when it starts with an HTML tag and OpenUI when it starts with an assignment; @inline and @openui still work
status: accepted
review_status: unreviewed
created: 2026-12-08
last_reviewed: 2026-12-08
---

# Block type is detected from the first line

## Choice

`parseBlock` keeps its order: `@inline`/`@openui` first line wins; otherwise a valid widget id on the first line is a named widget (unchanged); otherwise the first non-empty line decides. A line starting with an HTML tag, comment or doctype is inline. A line shaped like `name = value` or `$name = value` is OpenUI. Anything else stays invalid with the existing error card. Trailing `@config` works the same in all cases.

## Reason

The user asked to drop the markers. Detection only runs for blocks that were invalid before, so no existing widget block changes meaning, and it needs no vault lookup. This partly supersedes "There is no content sniffing" in `2026-11-28-inline-ui-blocks.md`: the risk named there (misclassifying CSS, JavaScript or prose) is avoided by matching only a leading tag or assignment, so bare CSS or JS still needs `@inline`.

## Consequences

- A plain widget id still means a widget; a one-word inline block cannot exist unmarked.
- Prose, bare CSS and bare JavaScript remain invalid and the card still offers the markers.
- `@inline`/`@openui` remain valid, so existing notes and saved prompts keep working.
- The widget prompt and README show unmarked blocks.
