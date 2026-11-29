# Workflow guide

This page is a short reference. The dashboard's **Guide** is generated from the skills, and the **Flow map** shows the declared stage graph.

Open the dashboard from the session header or the `Open dashboard` command. The panel shows the current session's project; there is no server and no project switcher.

## Stages

**Clarify → Plan → Split → Build → Review → Done.** The Guide lists the skills in each stage, and Start here lists the computed entry points. The Flow map names a feature's current stage and its next skill.

## Rules

- Every task builds through `write-tests-first`; `check-docs-are-current` is the cross-cutting review hub.
- A small agreed task can skip the middle stages and run `implement-task` with a short plan.
- UI work starts from `DESIGN.md` (the project's UI rules) and `design-user-interface`: the agent asks you focused questions and shows quick HTML sketches in the Questions view, so you choose by looking before any code is written. The Design view shows `DESIGN.md` and every sketch.
- Review comments on a document are part of its work. Resolve open ones and tick them.
- Pausing? `handoff` saves a note in `work/handoffs/`; the newest open note appears under Where we left off.
- The skills stop before a commit. You approve the changed files, checks, and diff; a push needs its own approval. `write-pull-request-description` drafts PR text and never publishes it.

Statuses are listed in `setup.md` and on the dashboard's Guide.
