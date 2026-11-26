import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { FileView } from '../types'

const PANE = 'file-pane'
const MAX_BYTES = 256 * 1024
const MAX_DRAWN = 60_000

const view = atom({ plugin: 'file-pane', key: 'view' } as const, { dir: '.', mode: 'browse' } as FileView, {
  shape: 'view-1',
})

// The edit buffer lives here, not in state: a write per keystroke would
// redraw the pane under the person's own typing. It is read when they press
// Save or Diff, and seeded again whenever a file is opened.
const buffers = new Map<string, string>()

const join = (dir: string, name: string) => (dir.endsWith('/') ? dir + name : `${dir}/${name}`)

const parentOf = (dir: string) => {
  const cut = dir.lastIndexOf('/')
  return cut <= 0 ? '/' : dir.slice(0, cut)
}

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1) || path

/** One hunk, by the lines the two texts do not share at either end. */
const unifiedDiff = (path: string, before: string, after: string) => {
  const a = before.split('\n')
  const b = after.split('\n')
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  )
    tail++
  const removed = a.slice(head, a.length - tail)
  const added = b.slice(head, b.length - tail)
  if (removed.length === 0 && added.length === 0) return ''
  const CTX = 3
  const from = Math.max(0, head - CTX)
  const lead = a.slice(from, head)
  const trail = a.slice(a.length - tail, Math.min(a.length, a.length - tail + CTX))
  const start = from + 1
  const aLen = lead.length + removed.length + trail.length
  const bLen = lead.length + added.length + trail.length
  return [
    `--- a/${nameOf(path)}`,
    `+++ b/${nameOf(path)}`,
    `@@ -${start},${aLen} +${start},${bLen} @@`,
    ...lead.map(line => ` ${line}`),
    ...removed.map(line => `-${line}`),
    ...added.map(line => `+${line}`),
    ...trail.map(line => ` ${line}`),
  ].join('\n')
}

/** Reads a file into the buffer and the pane, or says why it did not. */
async function openFile($: EngineInterface, path: string, mode: 'view' | 'edit') {
  const stat = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
  if (stat === undefined) {
    await update($, view, old => ({ ...old, note: `${nameOf(path)}: no such file` }))
    return
  }
  if (stat.kind !== 'file') {
    await update($, view, old => ({ ...old, dir: stat.realPath ?? path, mode: 'browse' as const, note: undefined }))
    return
  }
  if (stat.size > MAX_BYTES) {
    await update($, view, old => ({
      ...old,
      note: `${nameOf(path)} is ${Math.round(stat.size / 1024)} KiB — too large to edit here`,
    }))
    return
  }
  const text = await $.fs.read(path).catch(() => undefined)
  if (typeof text !== 'string') {
    await update($, view, old => ({ ...old, note: `${nameOf(path)}: could not be read` }))
    return
  }
  if (text.includes('\u0000')) {
    await update($, view, old => ({ ...old, note: `${nameOf(path)} is not text` }))
    return
  }
  const full = stat.realPath ?? path
  buffers.set(full, text)
  await update($, view, old => ({
    ...old,
    dir: parentOf(full),
    path: full,
    mode,
    original: text,
    note: undefined,
  }))
}

async function save($: EngineInterface, path: string) {
  const text = buffers.get(path)
  if (text === undefined) return
  try {
    await $.fs.write(path, text)
    await update($, view, old => ({ ...old, mode: 'view' as const, original: text, note: `saved ${nameOf(path)}` }))
    $.ui.toast(`Saved ${nameOf(path)}`)
  } catch (err) {
    await update($, view, old => ({ ...old, note: `could not save: ${String(err)}` }))
  }
}


export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'files',
      description: 'Browse, view and edit files in a pane',
      argumentHint: 'path',
    })
    const here = await $.fs.stat('.', { resolve: true }).catch(() => undefined)
    await update($, view, old => (old.dir === '.' ? { ...old, dir: here?.realPath ?? '.' } : old))
    void $.ui.open({ id: PANE, title: 'Files' })

    return next(e)
  })

  on('command.run', { command: 'files' }, async ($, e) => {
    const asked = e.args.trim()
    if (asked !== '') await openFile($, asked, 'view')
    await $.ui.open({ id: PANE, title: 'Files' })

    return { text: asked === '' ? 'Files pane opened.' : `Files pane opened at ${asked}.` }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input, Code } = $.ui.resolve(e)
    const now = await read($, view)
    const note = now.note === undefined ? null : <Text color="warning">{now.note}</Text>

    if (now.mode === 'browse' || now.path === undefined) {
      const entries = await $.fs.list(now.dir).catch(() => [])
      const sorted = [...entries]
        .sort((a, b) =>
          a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1,
        )
        .slice(0, 300)

      return (
        <Box flexDirection="column">
          <Text bold wrap="truncate-start">
            {now.dir}
          </Text>
          {note}
          <Button key="up" plain hotkey="u" onPress={() => update($, view, old => ({ ...old, dir: parentOf(old.dir), note: undefined }))}>
            ../
          </Button>
          {sorted.length === 0 && <Text dimColor>empty</Text>}
          {sorted.map(entry => (
            <Button
              key={entry.name}
              plain
              onPress={() =>
                entry.kind === 'dir'
                  ? update($, view, old => ({ ...old, dir: join(old.dir, entry.name), note: undefined }))
                  : openFile($, join(now.dir, entry.name), 'view')
              }
            >
              {entry.kind === 'dir' ? `${entry.name}/` : entry.name}
            </Button>
          ))}
          {entries.length > sorted.length && (
            <Text dimColor>{entries.length - sorted.length} more not shown</Text>
          )}
        </Box>
      )
    }

    const path = now.path
    const back = (
      <Button key="back" hotkey="b" onPress={() => update($, view, old => ({ ...old, mode: 'browse' as const, note: undefined }))}>
        Files
      </Button>
    )

    if (now.mode === 'edit') {
      const text = buffers.get(path) ?? now.original ?? ''
      const rows = Math.min(20, Math.max(8, text.split('\n').length))

      return (
        <Box flexDirection="column">
          <Text bold wrap="truncate-start">
            editing {path}
          </Text>
          {note}
          <Input
            key="buffer"
            rows={rows}
            value={text}
            submitLabel="save"
            autoFocus
            onInput={value => buffers.set(path, value)}
            onSubmit={value => {
              buffers.set(path, value)
              void save($, path)
            }}
          />
          <Box>
            <Button key="save" variant="primary" hotkey="s" onPress={() => save($, path)}>
              Save
            </Button>
            <Button key="diff" hotkey="d" onPress={() => update($, view, old => ({ ...old, mode: 'diff' as const, note: undefined }))}>
              Diff
            </Button>
            <Button
              key="cancel"
              hotkey="c"
              onPress={() => {
                buffers.set(path, now.original ?? '')
                void update($, view, old => ({ ...old, mode: 'view' as const, note: 'edits discarded' }))
              }}
            >
              Cancel
            </Button>
          </Box>
          <Text dimColor>
            Enter saves; use the newline key for a line break. If no field shows above, this app
            build does not draw Input.
          </Text>
        </Box>
      )
    }

    if (now.mode === 'diff') {
      const diff = unifiedDiff(path, now.original ?? '', buffers.get(path) ?? now.original ?? '')

      return (
        <Box flexDirection="column">
          <Text bold wrap="truncate-start">
            {nameOf(path)} — unsaved changes
          </Text>
          {note}
          {diff === '' ? (
            <Text dimColor>no changes</Text>
          ) : (
            <Code source={diff.slice(0, MAX_DRAWN)} format="diff" wrap="wrap" />
          )}
          <Box>
            <Button key="save" variant="primary" hotkey="s" onPress={() => save($, path)}>
              Save
            </Button>
            <Button key="edit" hotkey="e" onPress={() => update($, view, old => ({ ...old, mode: 'edit' as const, note: undefined }))}>
              Keep editing
            </Button>
          </Box>
        </Box>
      )
    }

    const source = now.original ?? ''
    const dirty = (buffers.get(path) ?? source) !== source

    return (
      <Box flexDirection="column">
        <Text bold wrap="truncate-start">
          {path}
        </Text>
        {note}
        <Box>
          <Button key="edit" variant="primary" hotkey="e" onPress={() => update($, view, old => ({ ...old, mode: 'edit' as const, note: undefined }))}>
            Edit
          </Button>
          {dirty && (
            <Button key="diff" hotkey="d" onPress={() => update($, view, old => ({ ...old, mode: 'diff' as const, note: undefined }))}>
              Diff
            </Button>
          )}
          <Button key="reload" hotkey="r" onPress={() => openFile($, path, 'view')}>
            Reload
          </Button>
          {back}
        </Box>
        <Code source={source.slice(0, MAX_DRAWN)} path={path} startLine={1} wrap="wrap" />
        {source.length > MAX_DRAWN && (
          <Text dimColor>first {MAX_DRAWN} characters shown</Text>
        )}
      </Box>
    )
  })
}
