---
title: How should relative links in rendered OpenUI Markdown behave?
summary: Choose whether relative Markdown links delegate to Obsidian like internal links
status: resolved
type: choice
options:
  - Delegate through workspace.openLinkText
  - Leave them to Obsidian
  - Ignore them with a notice
created: 2026-12-05
updated: 2026-12-05
---

# How should relative links in rendered OpenUI Markdown behave?

## Question

OpenUI Markdown already delegates `a.internal-link` to `workspace.openLinkText` and external
`http(s)` links through the URL policy. A relative `href="note"` currently falls through. How
should it behave?

## Why it matters

Delegating relative links makes Markdown links work like note links, but needs a clear source
path and unresolved-link handling. Leaving them to Obsidian may do nothing inside the shadow
root. Ignoring them with a notice is safer but worse for normal link authoring.

## Answer
Leave them to Obsidian
