---
title: Encode multiline config values with @json
summary: Block config stays one line per key; Janus writes strings that need it as @json "...", decodes them on read, and leaves unmarked values literal
status: accepted
review_status: reviewed
created: 2026-12-02
last_reviewed: 2026-12-02
---

# Encode multiline config values with @json

## Choice

Block config remains one `key: value` line per key. Janus owns the encoding:

- When a string value contains a control character (including a newline or tab), has leading or trailing whitespace, or starts with `@json `, the writer stores it as:

  ```text
  text: @json "line one\nline two"
  ```

- The reader strips `@json ` and JSON-parses the rest. `janus.context.config` returns the original string, so a widget never sees the marker or the escapes.
- Any other value is written and read literally. `text: "Hello"` is the five characters `"Hello"` including the quotes; Janus does not infer JSON from quotes.
- The config editor shows a decoded multiline value in a textarea and re-encodes it on save.
- Structured values such as `card1: {"title":"First card"}` are not string literals and are left for the widget to parse.

## Reason

The previous writer did `value.replace(/[\r\n]+/g, " ")`. That silently destroyed newlines: a multiline card became one line, and Markdown lists or paragraphs could never survive a save. Silent data loss is not an acceptable platform behaviour.

Decoding every quoted value as JSON was rejected. It would turn hand-written `text: "Hello"` into `Hello`, interpret backslashes in Windows paths, behave inconsistently for invalid JSON, change existing notes retroactively, and still not round-trip a literal quoted string without encoding every value.

An explicit marker keeps the source literal and the rule simple: marked values are encoded, everything else is text.

## Consequences

- The block source shows `@json "..."` for multiline values. That is the visible cost of keeping the config one line per key.
- A value that literally starts with `@json ` is encoded so it round-trips; a hand-written value with the marker is intentionally decoded.
- Existing bare JSON strings from the inline-card prototype still need their widget-level legacy decoder until they are saved once; after that the platform marker is used.
- The config editor uses a textarea for values containing newlines, so opening and saving a block does not flatten them.
- `updateConfig`, `widgetBlockSource` and `parseConfig` share the same serializer/reader; tests cover newlines, whitespace, literal quotes, a leading marker, and numbers/booleans.

## Alternatives

- **Reject multiline values** (`CONFIG_VALUE_MULTILINE`). Explicit, but every widget with multiline text must JSON-encode it and document that.
- **Decode any JSON string literal.** Ambiguous, retroactive, and inconsistent; rejected.
- **Store content in frontmatter or `Janus/data`.** Keeps the block clean, but the value is no longer visible in the block and the block is no longer self-contained.
