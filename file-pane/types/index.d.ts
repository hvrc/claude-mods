export type FileMode = 'browse' | 'view' | 'edit' | 'diff'

export type FileView = {
  /** The directory the browser is in, absolute. */
  dir: string
  /** The file opened, absolute; absent while browsing. */
  path?: string
  mode: FileMode
  /** The file's text as last read or saved. */
  original?: string
  /** A line for the person: what was saved, or why nothing was. */
  note?: string
}

declare module 'claude-code' {
  interface PluginState {
    'file-pane': { view: Shaped<FileView> }
  }
}
