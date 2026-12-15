// Where process files live. The app talks to this interface only, so a browser store,
// a folder on disk and a GitHub repository behave the same from the editor's side.

export type AdapterKind = 'browser' | 'memory' | 'local' | 'github'

export interface FileEntry {
  /** Path relative to the workspace root, using "/" */
  path: string
  name: string
  size?: number
  /** Whatever the store uses to detect changes made elsewhere (a file stamp, a git blob sha) */
  revision?: string
}

export interface ReadResult { content: string; revision?: string }

export interface WriteOptions {
  /** The revision this edit started from. If the file has changed since, the write is refused. */
  revision?: string
  /** Replace a file that already exists although no revision was given */
  overwrite?: boolean
  /** Commit message, for stores that keep history */
  message?: string
}

export interface StorageAdapter {
  readonly kind: AdapterKind
  /** Short name for the explorer header */
  readonly label: string
  /** Second line: branch and folder, or a note */
  readonly detail?: string
  /** True when saving is cheap and leaves no history, so it can happen automatically */
  readonly autosave: boolean
  /** True when files really persist (false for the in-memory fallback) */
  readonly persistent: boolean
  /** Process files and importable files under the root, recursively */
  list(): Promise<FileEntry[]>
  read(path: string): Promise<ReadResult>
  write(path: string, content: string, opts?: WriteOptions): Promise<{ revision?: string }>
  remove(path: string, opts?: { revision?: string; message?: string }): Promise<void>
  rename(from: string, to: string, opts?: { revision?: string; message?: string }): Promise<{ revision?: string }>
}

/** The file changed since it was opened, or a file with that name already exists. */
export class ConflictError extends Error {
  constructor(readonly path: string, readonly reason: 'changed' | 'exists') {
    super(reason === 'exists' ? `${path} already exists` : `${path} was changed somewhere else`)
    this.name = 'ConflictError'
  }
}

export type StorageErrorCode = 'auth' | 'permission' | 'notfound' | 'rate' | 'network' | 'unsupported' | 'other'

export class StorageError extends Error {
  constructor(readonly code: StorageErrorCode, message: string) {
    super(message)
    this.name = 'StorageError'
  }
}

export const PROCESS_EXT = /\.raci\.json$/i
export const IMPORT_EXT = /\.(md|markdown|mmd|mermaid|csv|tsv)$/i
export const isProcessPath = (p: string) => PROCESS_EXT.test(p)
export const isImportPath = (p: string) => IMPORT_EXT.test(p)
export const WORKSPACE_EXT = /(^|\/)workspace\.raci-workspace\.json$/i
export const isWorkspaceFile = (p: string) => WORKSPACE_EXT.test(p)
export const HISTORY_FILE_EXT = /\.raci-history\.json$/i
export const isHistoryFile = (p: string) => HISTORY_FILE_EXT.test(p)
export const isRelevantPath = (p: string) => isProcessPath(p) || isImportPath(p) || isWorkspaceFile(p) || isHistoryFile(p)

export function normalizePath(path: string): string {
  const parts = path.split('/').map((s) => s.trim()).filter((s) => s && s !== '.')
  if (parts.some((s) => s === '..')) throw new StorageError('other', 'A path cannot contain ".."')
  return parts.join('/')
}
export const basename = (p: string) => p.slice(p.lastIndexOf('/') + 1)
export const dirname = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')

/** A readable message for anything a store can throw. */
export function describeError(e: unknown): string {
  if (e instanceof ConflictError) return e.message
  if (e instanceof StorageError) return e.message
  if (e instanceof DOMException) {
    if (e.name === 'NotAllowedError') return 'The browser did not allow access to that folder. Choose it again and allow editing.'
    if (e.name === 'NotFoundError') return 'That file or folder no longer exists.'
    if (e.name === 'QuotaExceededError') return 'The browser storage is full.'
    if (e.name === 'AbortError') return 'Cancelled.'
  }
  return e instanceof Error ? e.message : String(e)
}

/** Plain code-unit order, so every store lists files the same way in every locale. */
export const byPath = (a: { path: string }, b: { path: string }) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)

export const stamp = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
