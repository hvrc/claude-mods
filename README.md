# hvrc-mods

Claude Code mods (plugins that change Claude's own interface) kept here so they
outlive the session that wrote them.

## file-pane

A pane that browses, views and edits files, built to be usable from the Claude
mobile app — the phone attaches to a session as a `mobile` surface and draws the
pane in its Mods sheet. `/files` opens it, `/files <path>` jumps to a file. See
[file-pane/README.md](file-pane/README.md) for the modes and limits.

## Install

At the prompt of a Claude Code session:

```
/plugin install file-pane --marketplace hvrc/claude-mods
```

From a shell:

```
claude plugin install file-pane --marketplace hvrc/claude-mods
```

To have a repository load it with no install step, commit a `.claude/settings.json`
there naming this marketplace in `extraKnownMarketplaces` and the mod in
`enabledPlugins`.
