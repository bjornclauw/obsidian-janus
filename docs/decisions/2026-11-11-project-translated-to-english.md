---
title: Project translated to English
summary: All text in the project — docs, user-facing strings, code identifiers and comments — is English; the default `dateField` changed from `datum` to `date`.
status: accepted
review_status: reviewed
last_reviewed: 2026-11-11
created: 2026-11-11
---

# Project translated to English

## Decision

Bjorn chose on 2026-11-11 to make the whole project English: docs, UI strings, code identifiers, comments, widget text and the demo note template. This replaces the earlier convention that user-facing strings were Dutch.

With it, the `listNotes` default `dateField` changed from `datum` to `date`, and the `new-wpi` widget generates English notes (`type: work-inspection`, `date`, `time`, `location`, `function_location`, `attendees`, tags `positive`/`error`/`warning`) into `Technicians/WorkInspections` by default.

**Update 2026-11-11:** the `new-wpi` widget was later removed from the repo (it described Bjorn's work processes) and replaced by the neutral `new-note` demo widget; `new-wpi` now lives only in Bjorn's private vault.

## Consequences

- Notes that use the older Dutch frontmatter keys (`datum`, …) no longer match date filtering by default; they must pass `dateField: "datum"` explicitly in the `listNotes` options.
- Widgets updated from an older copy of the demo vault keep their Dutch templates; copy the new `Janus` folder to get the English ones.
- New text added to the project is English.
