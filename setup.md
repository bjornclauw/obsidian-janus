# Setup guide

This page is the quick reference for the files and status rules the suite uses. The dashboard's Guide is generated from the skills.

## Files

Every file keeps frontmatter headers the preview reads: `title`, `summary`, `status`, and `review_status`. Requests also have `kind` (`bug` or `improvement`) and `created`, and a promoted request also has `promoted_to`; tasks and questions also have `blocked_by`; phased tasks and phase files also have `phase`; questions also have `type` (`choice`, `multi`, `text`), optional `options` (first listed is the recommended answer), and optional `topic` (`ui`, `data`, `api`, `copy`, or `performance`); reviewed docs can add `last_reviewed`. Plans use `work/<plan-name>/plan.md`; complex plans add `phase-<code>-<name>.md` beside the plan; tasks live in `tasks/` (phased tasks are `<code>-<number>-<name>.md`); large-effort questions live in `questions/`; handoff notes live in `work/handoffs/` (`type: handoff`, `created`, and an optional `feature`). Durable project docs such as runbooks and requirements live under `docs/`.

## Status at a glance

- **Requests**: `new` not reviewed, `needs-info` waiting on an answer, `ready` can be scheduled, `in-progress` being worked on, `processed` handed off or delivered, `done` older completed status (read as processed), `declined` not being done. Untouched `new` requests can be removed to `work/inbox/.removed/` with Undo; that folder is skipped.
- **Tasks**: `ready` can start now, `blocked` waiting on another task, `in-progress` being implemented, `done` implemented and checked.
- **Questions**: `open` not resolved yet, `blocked` depends on another question, `in-progress` being researched or discussed, `needs-info` skipped or waiting on an answer, `resolved` answered and recorded in the plan.
- **Plans and phases**: `active` while work is open, `done` when every acceptance check passed and the gate/result is recorded, `superseded` when replaced. **Docs**: `active` for a live plan text, `accepted` for a durable decision, `reference` for checked research. `review_status`: `not-checked` until reviewed, `reviewed` when verified, `needs-review` appears under Needs you on the dashboard.
- **Handoff notes**: `open` not picked up yet, `done` another session continued from it.

## Daily use

You never copy templates by hand — each skill creates its own files. Skills live outside the project in your agent's skills folder; `improve-agent-setup` fixes the setup after repeated friction. The dashboard edits Markdown only through the question files you answer and the `## Comments` section when you add, resolve or delete a review comment. Comments are `- [ ]` lines (open) and `- [x]` lines (resolved, with `— done: what changed`); **Copy for agent** hands the open ones to your agent. The Commits page shows the repository's history and needs Git. Open the dashboard from the session header or the `Open dashboard` command; it is a native panel with no server to start.
