---
title: Inline UI blocks render from the note
summary: A ui block with an @inline first line renders inline HTML/CSS/JS with the widget pipeline, and can be saved as a widget
status: accepted
review_status: reviewed
created: 2026-11-28
last_reviewed: 2026-11-29
---

# Inline UI blocks render from the note

## Choice

A `ui` code block is inline only when its first line is `@inline` (case-insensitive). The marker line is removed; the rest of the block is one HTML document or fragment with embedded `<style>` and `<script>` elements. The renderer extracts the CSS and scripts and mounts them with the same Shadow DOM, scoped `document`/`window` and `ui` API as a named widget. `ui.context.widget` is `"inline"`; `ui.context.config` is empty unless the block has an optional trailing `@config` section.

There is no content sniffing. Every other block is a widget: first line is the widget id, remaining lines are `key: value` config, exactly as before. If the first line is not a valid widget id, the block shows a visible error with an "Add `@inline`" action that inserts the marker and re-renders.

Existing widget blocks keep the first-line widget-id + `key: value` format. Inline mode is on by default, with an opt-out setting.

An inline block can be saved as a normal three-file widget through the Live Preview block header and a command. The split writes `index.html` (markup and metadata), `style.css` and `script.js`; replacing the block with the new widget name is optional and on by default.

## Reason

Agents know HTML, CSS and JavaScript better than DataviewJS. A single HTML document is their natural output and avoids delimiter-in-block problems that `html:`/`css:`/`js:` section markers would introduce. Reusing the widget pipeline keeps API, scoping, state and cleanup identical, so inline is a new input shape, not a second runtime.

One explicit marker is simpler and safer than content detection. It never changes the meaning of an existing widget block, needs no vault lookup, and cannot misclassify CSS, JavaScript or prose as HTML. The error with a one-click fix makes the marker discoverable, and the LLM guide can state one absolute rule. Content sniffing and widget-first fallbacks were considered; both still need the marker for some inputs and make the rule harder to explain.

## Consequences

- An inline block must start with `@inline`; an HTML block without the marker is an error, not a silent inline render.
- The error action inserts the marker at the top of the block and preserves the content. If section info is unavailable, it gives the manual instruction instead.
- A block whose first line is a valid widget id but was meant to be inline still needs the marker; a missing-widget error is not converted automatically.
- An inline block has no `key: value` configuration unless it adds an optional trailing `@config` section; use a widget when configuration is central to the UI.
- The block's source hash is the `ui.state` key, so editing the block resets its state.
- Triple backticks inside inline code require a longer outer fence; the docs must show this.
- Inline code is fully trusted code with the same privileges as a widget; the Shadow DOM is not a sandbox.
- Saving and replacing a block is destructive; the modal keeps the replace checkbox visible and defaulted on. If the inline block has an `@config` section, its lines are copied into the replacement widget block.
- `parseUiBlock()` becomes the single detection point; widget and picker paths must stay unchanged.

Decided 2026-11-28 for `work/inline-widgets/`.
