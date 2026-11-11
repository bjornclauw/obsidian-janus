# Local work files

Markdown files in this directory are the source of truth for incoming work and active plans. Open the dashboard with `launch-dashboard`; it gives you an overview, lets you read these files and comment on them, and shows Git history when the server is running.

## Folders

```text
work/
  inbox/                         one file per bug or feature request
    YYYY-MM-DD-short-name.md
  handoffs/                      one note per session handoff
    YYYY-MM-DD-short-name.md
  <feature-name>/
    plan.md                      goal and agreed behavior
    spec-*.md                    staged build specifications (optional)
    tasks/
      01-short-task-name.md      one file per task
  <large-effort>/
    plan.md                      goal, open questions, and decisions so far
    spec-*.md                    staged build specifications (optional)
    questions/
      01-short-question.md       one decision question per file
```

Create folders and files only when needed. A small request may stay as one inbox file; it does not need a plan or task list.

Request, plan, task, and project-question templates are stored with the skills that create them. Each skill uses its bundled template when it first creates a file, so there is no second template copy to maintain.

## Request status

Each inbox file has one `status` value:

- `new`: not reviewed yet
- `needs-info`: waiting for an answer
- `ready`: clear enough to schedule
- `in-progress`: someone is working on it
- `done`: completed and checked
- `declined`: not being done; keep the reason in the request file

## Task status

Each task has one `status` value:

- `ready`: can start now
- `blocked`: waiting for another task
- `in-progress`: being implemented
- `done`: implemented and checked

Use `blocked_by` to list task filenames that must finish first. A task is ready when all listed tasks are done.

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

## Review comments

The user can comment on any Markdown file from the dashboard. Comments live in that file under a `## Comments` heading, one checkbox line each:

```markdown
## Comments

- [ ] 2026-11-02 Say what happens when the report is signed twice.
- [x] 2026-10-30 Use "supervisor", not "shift lead" — done: renamed in the plan and spec.
```

- `- [ ]` is open. It is an instruction from the user: address it as part of the work on that file.
- `- [x]` is resolved history. Do not act on it again.
- When you handle a comment, tick it and append ` — done: <what changed>`. If you cannot or should not, leave it unticked and tell the user why.
- Other lines under `## Comments`, such as dated notes on question files, are plain notes, not tasks.
- Never delete a comment.

## Updating work files

- Keep dated notes and review comments under the file's `## Comments` heading.
- Update the same file as its status changes; do not create a second copy to represent the same request.
- Keep completed files as history. The dashboard separates completed work from active work.
- If a request is declined, record the reason in that request file. Create a separate decision note only when the reason will matter for future requests.
- Open the dashboard with `launch-dashboard`. One server serves every registered project; switch projects from the dashboard menu. With the server running, the dashboard re-reads the files when you return to its tab.
- The dashboard is global; do not add dashboard files or generated data to the project.
