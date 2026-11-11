# Setup guide

This page is the quick reference for the files and status rules the suite uses. The dashboard's Guide page keeps the same content inline.

## Files

Every file keeps frontmatter headers the preview reads: `title`, `summary`, `status`, and `review_status`. Requests also have `kind` and `created`; tasks and questions also have `blocked_by`; questions also have `type` (`choice`, `multi`, `text`), optional `options` (first listed is the recommended answer), and optional `topic` (`ui` marks a frontend or UI design question); reviewed docs can add `last_reviewed`. Plans use `work/<feature>/plan.md`, tasks live in `tasks/`, staged specs use `work/<feature>/spec-*.md`, and large-effort questions live in `questions/`, and handoff notes live in `work/handoffs/` (`type: handoff`, `created`, and an optional `feature`). Durable project docs such as runbooks and requirements live under `docs/`.

## Status at a glance

- **Requests**: `new` not reviewed, `needs-info` waiting on an answer, `ready` can be scheduled, `in-progress` being worked on, `done` / `declined` finished history.
- **Tasks**: `ready` can start now, `blocked` waiting on another task, `in-progress` being implemented, `done` implemented and checked.
- **Questions**: `open` not resolved yet, `blocked` depends on another question, `in-progress` being researched or discussed, `needs-info` skipped or waiting on an answer, `resolved` answered and recorded in the plan.
- **Plans and docs**: `active` plan being built, `accepted` durable decision, `reference` checked research. `review_status`: `not-checked` until reviewed, `current` when verified, `needs-review` appears under Needs you on the dashboard.
- **Handoff notes**: `open` not picked up yet, `done` another session continued from it.

## Daily use

You never copy templates by hand — each skill creates its own files. Skills live outside the project in your agent's skills folder; `improve-agent-setup` fixes the setup after repeated friction. The global dashboard server edits Markdown only through the question files you answer and the `## Comments` section when you add, resolve or delete a review comment. Comments are `- [ ]` lines (open) and `- [x]` lines (resolved, with `— done: what changed`); **Copy for agent** hands the open ones to your agent. The Commits page shows the repository's history and needs the server and Git. Start the dashboard with `launch-dashboard`; one server serves every registered project.
