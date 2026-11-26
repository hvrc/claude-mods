# file-pane

A pane that browses, views and edits files from inside Claude Code — built to be
usable from the Claude mobile app, where the pane shows up in the Mods sheet.

Open it with `/files`, or `/files <path>` to jump straight to a file. The pane has
four modes:

- **browse** — the directory listing, folders first; tap a folder to walk into it,
  `../` to go up, a file to open it.
- **view** — the file as syntax-highlighted `Code` with a line-number gutter, plus
  Edit, Reload and Files buttons (and Diff while there are unsaved edits).
- **edit** — a multi-line `Input` seeded with the file's text. Enter saves; the
  newline key breaks a line. Save, Diff and Cancel sit under the field.
- **diff** — the unsaved edits as a unified diff, with Save and Keep editing.

Limits worth knowing: files over 256 KiB and files holding a NUL byte are refused,
and the view draws the first 60,000 characters of a file. The edit buffer lives in
the module, not in session state, so typing does not redraw the pane under the
person's own cursor; it is seeded on every open and read when Save or Diff is
pressed. On mobile, `Input` draws only if that build of the app declares it, which
the hook cannot detect — the field's footnote says so.

Files are read and written on whatever machine the Claude Code session runs on, not
on the phone.

## Install

```
/plugin install file-pane --marketplace hvrc/claude-mods
```
