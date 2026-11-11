# Workflow guide

This page is the quick reference for how skills flow through a project. The dashboard's Guide page keeps the same content inline.

Open the dashboard with `launch-dashboard`. One server serves every registered project, so switching projects does not start another server.

## Main flow

1. **Clarify** — `plan-feature`
2. **Write the plan** — `write-spec`
3. **Split the work** — `split-into-tasks`
4. **Build and test** — `implement-task`, `build-from-task-list`
5. **Review** — `review-code-changes`
6. **You approve** — commit, then push

Step 6 is two approvals: you approve the commit, then you approve the push separately. A small agreed task can skip steps 2 and 3 and run `implement-task` with a three-line plan. Every task builds through `write-tests-first`. After building, `check-docs-are-current` keeps related plans, decisions, and docs matching the code; anything it cannot confirm appears under Needs you on the dashboard.

## Detours

- **Bug** — `fix-bug`, then `write-tests-first`; rejoin at step 5.
- **Incoming request** — `triage-work-inbox`; results: `ready`, `needs-info`, or `declined` with the reason kept in the file.
- **Large or unfamiliar codebase** — `define-project-terms` first, then `plan-large-project`, then `build-from-task-list`. Pausing? `handoff` saves a note in `work/handoffs/`.
- **UI work** — `design-user-interface` for data-heavy screens, dashboards, and visual verification; `build-prototype` when a visual choice needs a demo.
- **Facts and unknowns** — `ask-questions` in rounds, `research-topic`, `build-prototype`; record the answer in the plan or a decision, not the prototype.

Review comments you leave on a document are part of its work: the agent addresses open ones and ticks them. Every detour comes back to the main flow. Statuses are listed in `setup.md` and on the dashboard's Guide page.

## Approval gate

The skills stop before a commit. You approve the changed files, checks, and diff; a push needs its own approval. After review, `write-pull-request-description` drafts the PR text from the task, diff, and test results — it never publishes.
