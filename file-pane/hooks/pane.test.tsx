import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const PANE = {
  plugin: 'file-pane',
  component: 'Pane',
  requestId: 'file-pane',
  props: {
    title: 'Files',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const FILE = 'const greet = () => "hi"\nexport default greet\n'

/** The engine beneath: a tiny tree with one directory and one file. */
const stubFs = (
  on: On,
  written: string[],
  size = FILE.length,
) => {
  on('command.register', () => ({ value: { command: 'files' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.stat', (_, e) => ({
    value: {
      kind: e.path.endsWith('.ts') ? 'file' : 'dir',
      size: e.path.endsWith('.ts') ? size : 0,
      mtimeMs: 0,
      isLink: false,
      realPath: e.path === '.' ? '/work' : e.path,
    },
  }))
  on('fs.list', () => ({
    value: [
      { name: 'src', kind: 'dir', size: 0, mtimeMs: 0, isLink: false },
      { name: 'greet.ts', kind: 'file', size: FILE.length, mtimeMs: 0, isLink: false },
    ],
  }))
  on('fs.read', () => ({ value: FILE }))
  on('fs.write', (_, e) => {
    written.push(e.text)

    return { value: undefined }
  })
}

test('the pane browses, on every surface', async ($, on) => {
  stubFs(on, [])
  await $.session.start({ cwd: '/work', surface: 'mobile', isInteractive: true })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect((await ui.find({ type: 'Button', key: 'src' }))?.text).toBe('src/')
    expect(await ui.find({ type: 'Button', key: 'greet.ts' })).toBeTruthy()
    await ui.unmount()
  }
})

test('tapping a file shows its source, then edits and saves it', async ($, on) => {
  const written: string[] = []
  stubFs(on, written)
  await $.session.start({ cwd: '/work', surface: 'mobile', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })

  await ui.press({ key: 'greet.ts' })
  const code = await ui.find({ type: 'Code' })
  expect(code?.props?.source).toBe(FILE)

  await ui.press({ key: 'edit' })
  const field = await ui.find({ type: 'Input', key: 'buffer' })
  expect(field?.props?.value).toBe(FILE)

  await ui.input({
    key: 'buffer',
    text: 'const greet = () => "hello"\nexport default greet\n',
    kind: 'change',
  })
  await ui.press({ key: 'diff' })
  const diff = await ui.find({ type: 'Code' })
  expect(diff?.props?.format).toBe('diff')
  expect(diff?.props?.source).toContain('+const greet = () => "hello"')
  expect(diff?.props?.source).toContain('-const greet = () => "hi"')

  await ui.press({ key: 'save' })
  expect(written).toEqual(['const greet = () => "hello"\nexport default greet\n'])
  await ui.unmount()
})

test('a file too large to edit says so and is not read', async ($, on) => {
  stubFs(on, [], 9_000_000)
  await $.session.start({ cwd: '/work', surface: 'mobile', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })
  await ui.press({ key: 'greet.ts' })

  expect((await ui.find({ type: 'Text', text: /too large/ }))?.text).toContain('too large to edit')
  await ui.unmount()
})
