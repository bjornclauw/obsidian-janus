# Janus agent skills

Two self-contained skills for building Janus widgets and inline UI blocks in an Obsidian vault.

```text
janus-quickstart/      one page: valid blocks, config, print rules
janus-widgets/         full reference
  SKILL.md
  references/
    overview.md
    api.md
    lifecycle.md
    styling.md
    security.md
    errors.md
    patterns.md
    troubleshooting.md
```

`janus-quickstart` is the short version: the two block shapes, how optional config works in both, and how to keep controls out of PDF export. `janus-widgets` is the complete reference for the `ui` API, lifecycle, styling, errors and recipes.

There are no demo widgets to copy; the reference describes the API, file layout and rules, and the agent builds what the user asks for.

Both skills assume the default vault root `Janus` (`Janus/widgets`, `Janus/lib`, `Janus/data`). Existing `_UI` vaults are detected as a legacy root; if the user configured a different root, substitute it.

## Install

Copy `janus-quickstart`, and `janus-widgets` too when you want the full reference, into your agent's skills folder. For OpenCode, that is `~/.config/opencode/skills/` or a project `.opencode/skills/`.

The Janus plugin must be installed separately in Obsidian. The skills cannot install it.
