# Janus agent skills

`janus-widgets/SKILL.md` is a self-contained skill for building Janus widgets and inline UI blocks in an Obsidian vault.

The skill includes the complete reference an agent needs:

```text
janus-widgets/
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

There are no demo widgets to copy; the reference describes the complete API, file layout and rules, and the agent builds what the user asks for.

The skill assumes the default vault root `Janus` (`Janus/widgets`, `Janus/lib`, `Janus/data`). Existing `_UI` vaults are detected as a legacy root; if the user configured a different root, substitute it.

## Install

Copy the `janus-widgets` folder into your agent's skills folder. For OpenCode, that is `~/.config/opencode/skills/` or a project `.opencode/skills/`.

The Janus plugin must be installed separately in Obsidian. The skill cannot install it.
