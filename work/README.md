# Local work files

Markdown files in this directory are the source of truth for incoming work and active plans. Open the dashboard from the session header or the `Open Dashboard` command; it gives you an overview, lets you read these files and comment on them, and shows Git history.

## Folders

```text
work/
  inbox/                         one file per bug or improvement request
    YYYY-MM-DD-short-name.md
    .removed/                    requests removed from the dashboard; skipped and restorable
  handoffs/                      one note per session handoff
    YYYY-MM-DD-short-name.md
  <plan-name>/
    plan.md                      goal, shared behavior and decisions
    phase-<code>-<name>.md       one gated milestone (complex plans only)
    tasks/
      01-short-task-name.md      a simple-plan task
      02a-15-short-task-name.md  a task in phase 02a
    questions/
      01-short-question.md       one decision question per file
    sketches/
      01-topic-word.html         one HTML option per visual question
  <large-effort>/
    plan.md                      goal, open questions, and decisions so far
    phase-<code>-<name>.md       one gated milestone (complex efforts)
    tasks/                       the buildable slices
    questions/                   one decision question per file
```

Create folders and files only when needed. A small request may stay as one inbox file; it does not need a plan or task list. A direct request that spans several independent changes and has no plan does need a simple plan (`write-plan`) before the edits start. A simple plan has tasks directly under `tasks/`. A complex plan adds `phase-<code>-<name>.md` files and groups its tasks by phase.

Phase codes are `NN` or `NNx`, such as `00`, `01`, `02a`, `02b`, `03`. A late request may split a phase (`02c`) or start a new one (`06`); it does not renumber the effort. A phase has one gate.

A visual question can attach one HTML sketch per option through a `sketches` list in its frontmatter. Keep the files in `sketches/` next to `questions/` and name them by the question number; the panel previews each option and opens it full size. The project's UI rules live in `DESIGN.md` at the root.

Request, plan, phase, task, and question templates are stored with the skills that create them. Each skill uses its bundled template when it first creates a file, so there is no second template copy to maintain.

## Plan and phase status

A plan and a phase each have one `status` value:

- `active`: work is still open
- `done`: every acceptance check passed and the gate or result is recorded
- `superseded`: replaced by another plan or phase

A plan is `done` only when all its phases are done, or, for a simple plan, when its tasks and review are done. A phase is not done just because its task files are done; record `Result: passed YYYY-MM-DD` at its gate.

`spec` is not used. Old `spec-*.md` files migrate to `phase-*.md`.

## Request status

Each inbox file has one `status` value:

- `new`: not reviewed yet
- `needs-info`: waiting for an answer
- `ready`: clear enough to schedule
- `in-progress`: someone is working on it
- `processed`: intake is complete; delivered directly or promoted to a plan
- `done`: older completed status, still read as processed
- `declined`: not being done; keep the reason in the request file

A request's `kind` is `bug` or `improvement`. A small request is delivered directly and set to `processed`. When the work needs more than one delivery, create a plan, add `promoted_to: ../<plan-name>/plan.md` to the request, and set the request to `processed` immediately. The request stays in `work/inbox/`; the plan owns its progress, and its status and name show on the request. **Processed** shows handled requests that are not yet completed. **Completed** shows handled requests whose plan is done, or that never had a plan. A completed request shows the `Completed` status in the inbox even when its file still says `processed` or `done`.

A request with `status: new`, `review_status: not-checked` and no comments can be removed from the dashboard. Removal moves the file to `work/inbox/.removed/`; it is skipped by the dashboard and the same banner offers Undo. Decline touched requests instead of removing them.

## Task status

Each task has one `status` value:

- `ready`: can start now
- `blocked`: waiting on another task
- `in-progress`: being implemented
- `done`: implemented and checked

Use `blocked_by` to list task filenames that must finish first. A task is ready when all listed tasks are done. A phased task carries `phase: <code>` in its frontmatter, and its filename starts with the same code. A simple-plan task has no phase.

## Handoff status

Each handoff note has one `status` value:

- `open`: written, and no session has continued from it yet
- `done`: another session picked the work up

Handoff notes live in the project and may be committed. Keep secrets and personal data out of them.

## Large-project question status

Each question file has one `status` value:

- `open`: not resolved yet
- `blocked`: depends on another question
- `in-progress`: being researched or discussed
- `needs-info`: skipped or waiting on an answer the user has not given yet
- `resolved`: answered and recorded in the plan

## Review status

`review_status` is separate from `status`: `not-checked`, `needs-review`, `reviewed`. Use `needs-review` when the work needs the user's eyes; the user sets `reviewed` after the review or gate. Plans and phases follow the same values. A phase gate reviews the phase's tasks together; the user then approves the phase and its tasks as reviewed, leaving only unresolved items at `needs-review`. Only the user sets `review_status: reviewed` (the dashboard's Approve action or a manual edit); agents set `needs-review` when the user's eyes are needed and leave `reviewed` alone.

## Review comments

The user can comment on any Markdown file from the dashboard. Comments live in that file under a `## Comments` heading, one checkbox line each:

```markdown
## Comments

- [ ] 2026-11-02 Say what happens when the report is signed twice.
- [x] 2026-10-30 Use "supervisor", not "shift lead" — done: renamed in the plan and phase.
```

- `- [ ]` is open. It is an instruction from the user: address it as part of the work on that file.
- `- [x]` is resolved history. Do not act on it again.
- When you handle a comment, tick it and append ` — done: <what changed>`. If you cannot or should not, leave it unticked and tell the user why.
- Other lines under `## Comments`, such as dated notes on question files, are plain notes, not tasks.
- Never delete a comment.

## Updating work files

- Keep dated notes and review comments under the file's `## Comments` heading.
- Update the same file as its status changes; do not create a second copy to represent the same request.
- When a task is done, tick its own acceptance checks and its box in the phase file, or in the plan for a simple plan. When all tasks in a phase are done, run its gate, clear the phase and task review flags, and record `Result: passed <date>` before setting the phase `done`. Do not write a partial `Result:`; keep `Result: not recorded` and put pending checks in `## Comments` until the gate passes.
- Keep completed files as history. The dashboard separates completed work from active work.
- If a request is declined, record the reason in that request file. Create a separate decision note only when the reason will matter for future requests.
- Open the dashboard from the session header or the `Open Dashboard` command. The panel shows the current session's project; there is no server and no project switcher. It updates itself when work files change; the composer pill shows open questions and opens the Questions view, where the send button hands answered questions to the agent.
- The dashboard is a native panel; do not add dashboard files or generated data to the project.
