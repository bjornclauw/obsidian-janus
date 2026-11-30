---
title: Keep controls out of print with an opt-in class
summary: Widget content prints; elements marked .janus-no-print are hidden in print and PDF export by base Shadow DOM CSS
status: accepted
review_status: reviewed
created: 2026-11-30
last_reviewed: 2026-11-30
---

# Keep controls out of print with an opt-in class

## Choice

Every widget Shadow DOM gets one base rule before the widget's own CSS:

```css
@media print { .janus-no-print { display: none !important } }
.print .janus-no-print { display: none !important }
```

A widget or inline block puts interactive furniture — buttons, toolbars, filter rows, action bars — in an element with `class="janus-no-print"`. Everything else prints. The class is the documented contract in the README, the demo docs, the LLM guide and the `janus-quickstart` skill.

An empty `ui` block only shows the picker, which is editing furniture as well. `styles.css` hides `.janus-picker` in print and PDF with the same two rules, so an empty block prints nothing.

## Reason

Janus already prints the widget and hides its own editing header. Without a rule, every widget would repeat the same `@media print` boilerplate, and some would forget it. One base rule makes the behavior consistent and gives agents a single thing to remember.

The rule is opt-in per element because not every control is furniture. A printed checklist may need its checkboxes, and a form may be meant to print. Marking the wrapper lets the author keep data and labels on the page while removing only what cannot be used on paper.

## Alternatives

- Let each widget add its own `@media print` rule: correct but repeated, easy to forget, and agents have to relearn it every time.
- Hide every `button` and `input` automatically: simple, but breaks printed checklists and forms, and silently changes content the author wanted.
- Use only the `.print` body class: works in some export paths but not all; the media query is the reliable signal.
- Add a global document style: cannot reach into a Shadow DOM, so the rule must be injected with each widget.
- Do nothing: controls print as dead UI, which is the problem this solves.

## Consequences

- `.janus-no-print` is public API. Renaming it later breaks widgets.
- The rule is injected once per block; there is no per-widget cost and no configuration.
- A widget can still override it with a later `!important` rule, which is intentional: the author has the final say.
- The class hides elements, not data. Authors keep the result of an action outside the wrapper.
- The picker and error boxes sit outside the Shadow DOM. The picker is hidden in print by a separate rule in `styles.css`, so an empty `ui` block prints nothing; error boxes still print as content the reader may need.

Decided 2026-11-30 while adding the one-page skill.
