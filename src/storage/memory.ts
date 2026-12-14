import { byPath, ConflictError, StorageError, isRelevantPath, basename, normalizePath, stamp, type FileEntry, type ReadResult, type StorageAdapter, type WriteOptions } from './types'

interface Stored { content: string; revision: string }

/** Keeps files in memory. Used when the browser blocks its own storage, and in tests. */
export class MemoryAdapter implements StorageAdapter {
  readonly kind = 'memory' as const
  readonly autosave = true
  readonly persistent = false
  private files = new Map<string, Stored>()

  constructor(readonly label = 'This tab only', readonly detail: string | undefined = 'Nothing is kept after the tab closes') {}

  async list(): Promise<FileEntry[]> {
    return [...this.files.entries()]
      .filter(([p]) => isRelevantPath(p))
      .map(([path, f]) => ({ path, name: basename(path), size: f.content.length, revision: f.revision }))
      .sort(byPath)
  }

  async read(path: string): Promise<ReadResult> {
    const f = this.files.get(normalizePath(path))
    if (!f) throw new StorageError('notfound', `${path} was not found`)
    return { content: f.content, revision: f.revision }
  }

  async write(path: string, content: string, opts: WriteOptions = {}) {
    const p = normalizePath(path)
    const cur = this.files.get(p)
    if (cur) {
      if (opts.revision !== undefined ? cur.revision !== opts.revision : !opts.overwrite) {
        throw new ConflictError(p, opts.revision !== undefined ? 'changed' : 'exists')
      }
    }
    const revision = stamp()
    this.files.set(p, { content, revision })
    return { revision }
  }

  async remove(path: string, opts: { revision?: string } = {}) {
    const p = normalizePath(path)
    const cur = this.files.get(p)
    if (!cur) return
    if (opts.revision !== undefined && cur.revision !== opts.revision) throw new ConflictError(p, 'changed')
    this.files.delete(p)
  }

  async rename(from: string, to: string, opts: { revision?: string } = {}) {
    const { content } = await this.read(from)
    const out = await this.write(to, content)
    await this.remove(from, opts)
    return out
  }
}
