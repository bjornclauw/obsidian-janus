# obsidian-bridge (plugin: Janus)

Obsidian-plugin (TypeScript) that loads HTML/CSS/JavaScript widgets from the vault via `ui` code blocks and renders them in notes inside a Shadow DOM. Manifest id/name: `janus` / "Janus". Repo may still be named `obsidian-bridge`.

## Project files

Working state lives in Markdown files, not in chat. The global dashboard (started with the `launch-dashboard` skill) reads them, so keep their front matter and headings intact.

- Before starting work, read `work/README.md` and the matching request in `work/inbox/` or feature in `work/<feature>/` (`plan.md`, `tasks/`, `questions/`). If they conflict with the request, ask.
- Before making a design or technical choice, check `GLOSSARY.md` and `docs/decisions/`. Use the project's terms and follow accepted decisions; if one should change, ask and record the new decision.
- Record outcomes in the files: update task `status`, tick finished checks, save agreed terms and decisions, and put open questions in `work/<feature>/questions/`.
- Review comments: a `## Comments` section holds the user's comments on that document. `- [ ]` items are open and part of the work on that file. When you handle one, tick it and append ` — done: <what changed>`. Leave `- [x]` items alone.
- When pausing unfinished work, use the `handoff` skill (`work/handoffs/`). When told to continue from a handoff note, read it first, then mark it done.
- After the user answers questions in the dashboard, run `/answers <feature>`.
- Never commit or push without the user's explicit approval. `dashboard-data.js` is generated; do not commit it.

## Commands

- `npm run dev` — esbuild watch mode, writes `main.js`.
- `npm run build` — typecheck (`tsc -noEmit -skipLibCheck`) + production build.
- `npm run typecheck` — typecheck only.
- `npm test` — build, then Node tests (`node --test test/main.test.js test/api.test.js`). Run this before reporting any change done.

## Conventions

- Widget docs in `examples/vault/_UI/README.md` (API reference) and `LLM-GUIDE.md` (for local models) are user-facing; keep them in sync with `src/` changes.
- All text in the project — docs, user-facing strings, code identifiers and comments — is English (agreed 2026-11-11; replaces the earlier Dutch strings convention). The default `dateField` is `date`; notes using older Dutch frontmatter keys must pass `dateField` explicitly.
