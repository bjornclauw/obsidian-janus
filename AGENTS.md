# obsidian-plugin: Janus

Obsidian plugin (TypeScript) that loads HTML/CSS/JavaScript widgets from the vault via `ui` code blocks and renders them in notes inside a Shadow DOM. Manifest id/name: `janus` / "Janus". 


## Project files

Working state lives in Markdown files, not in chat. The dashboard reads them, so keep their front matter and headings intact.

- Before starting work, read `work/README.md` and the matching request in `work/inbox/` or plan in `work/<plan-name>/` (`plan.md`, `phase-*.md`, `tasks/`, `questions/`). If they conflict with the request, ask.
- Before making a design or technical choice, check `GLOSSARY.md` and `docs/decisions/`. Use the project's terms and follow accepted decisions; if one should change, ask and record the new decision.
- Before creating or changing a screen, layout, component or visual style, read `DESIGN.md` (the project's UI rules) and use the `design-user-interface` skill. If `DESIGN.md` is missing, use `define-design-language` first. Ask the user to choose visual options through sketches in the Questions view rather than guessing; the Design view shows `DESIGN.md` and the sketches.
- Record outcomes in the files: update task `status`, tick the task in its phase or plan, and close a phase or plan only at its gate. Save agreed terms and decisions, and put open questions in `work/<plan-name>/questions/`.
- Review comments: a `## Comments` section holds the user's comments on that document. `- [ ]` items are open and part of the work on that file. When you handle one, tick it and append ` — done: <what changed>`. Leave `- [x]` items alone.
- When pausing unfinished work, use the `handoff` skill (`work/handoffs/`). When told to continue from a handoff note, read it first, then mark it done.
- Answer questions in the dashboard's Questions view; the send button hands them to the agent.
- Open the dashboard from the session header or the `Open dashboard` command. It is a native panel; there is no server to start.
- Never commit or push without the user's explicit approval.

## Commands

- `npm run dev` — esbuild watch mode, writes `main.js`.
- `npm run build` — typecheck (`tsc -noEmit -skipLibCheck`) + production build.
- `npm run typecheck` — typecheck only.
- `npm test` — build, then Node tests (`node --test test/main.test.js test/api.test.js`). Run this before reporting any change done.

## Conventions

- Widget docs in `examples/vault/_UI/README.md` (API reference) and `LLM-GUIDE.md` (for local models) are user-facing; keep them in sync with `src/` changes.
- All text in the project — docs, user-facing strings, code identifiers and comments — is English (agreed 2026-11-11; replaces the earlier Dutch strings convention). The default `dateField` is `date`; notes using older Dutch frontmatter keys must pass `dateField` explicitly.
