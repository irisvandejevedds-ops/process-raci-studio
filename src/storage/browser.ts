import { MemoryAdapter } from './memory'
import { byPath, ConflictError, StorageError, isRelevantPath, basename, normalizePath, stamp, type FileEntry, type ReadResult, type StorageAdapter, type WriteOptions } from './types'

const DB = 'raci-studio'
const STORE = 'files'

interface Row { path: string; content: string; revision: string }

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is not available'))
    let req: IDBOpenDBRequest
    try {
      req = indexedDB.open(DB, 1)
    } catch (e) {
      return reject(e)
    }
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'path' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('The browser store is blocked by another tab'))
  })
}

/** Files kept in this browser (IndexedDB). Works everywhere, survives reloads, is private to this site. */
export class BrowserAdapter implements StorageAdapter {
  readonly kind = 'browser' as const
  readonly label = 'This browser'
  readonly detail = 'Private to this browser'
  readonly autosave = true
  readonly persistent = true

  private constructor(private db: IDBDatabase) {}

  /** Opens the browser store, or falls back to a memory store when the browser blocks storage. */
  static async open(): Promise<StorageAdapter> {
    try {
      return new BrowserAdapter(await open())
    } catch {
      return new MemoryAdapter()
    }
  }

  private run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, done: (v: T) => void, fail: (e: Error) => void) => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const t = this.db.transaction(STORE, mode)
      let value: T
      let failed: Error | undefined
      t.oncomplete = () => (failed ? reject(failed) : resolve(value))
      t.onabort = () => reject(failed ?? t.error ?? new Error('Browser store write was aborted'))
      t.onerror = () => reject(failed ?? t.error)
      work(t.objectStore(STORE), (v) => (value = v), (e) => {
        failed = e
        try {
          t.abort()
        } catch {
          /* already finished */
        }
      })
    })
  }

  async list(): Promise<FileEntry[]> {
    const rows = await this.run<Row[]>('readonly', (st, done) => {
      const req = st.getAll()
      req.onsuccess = () => done(req.result as Row[])
    })
    return rows
      .filter((r) => isRelevantPath(r.path))
      .map((r) => ({ path: r.path, name: basename(r.path), size: r.content.length, revision: r.revision }))
      .sort(byPath)
  }

  async read(path: string): Promise<ReadResult> {
    const p = normalizePath(path)
    const row = await this.run<Row | undefined>('readonly', (st, done) => {
      const req = st.get(p)
      req.onsuccess = () => done(req.result as Row | undefined)
    })
    if (!row) throw new StorageError('notfound', `${path} was not found`)
    return { content: row.content, revision: row.revision }
  }

  write(path: string, content: string, opts: WriteOptions = {}): Promise<{ revision?: string }> {
    const p = normalizePath(path)
    const revision = stamp()
    return this.run<{ revision?: string }>('readwrite', (st, done, fail) => {
      const get = st.get(p)
      get.onsuccess = () => {
        const cur = get.result as Row | undefined
        if (cur && (opts.revision !== undefined ? cur.revision !== opts.revision : !opts.overwrite)) {
          return fail(new ConflictError(p, opts.revision !== undefined ? 'changed' : 'exists'))
        }
        st.put({ path: p, content, revision } satisfies Row)
        done({ revision })
      }
    })
  }

  remove(path: string, opts: { revision?: string } = {}): Promise<void> {
    const p = normalizePath(path)
    return this.run<void>('readwrite', (st, done, fail) => {
      const get = st.get(p)
      get.onsuccess = () => {
        const cur = get.result as Row | undefined
        if (cur && opts.revision !== undefined && cur.revision !== opts.revision) return fail(new ConflictError(p, 'changed'))
        if (cur) st.delete(p)
        done(undefined)
      }
    })
  }

  async rename(from: string, to: string, opts: { revision?: string } = {}) {
    const { content } = await this.read(from)
    const out = await this.write(to, content)
    await this.remove(from, opts)
    return out
  }
}
