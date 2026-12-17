// Versions (set and named by a person) and backups (taken automatically, only so work cannot be lost) of a process,
// kept beside it for stores that save automatically. On GitHub the commits do this.
// One file per process under .versions/: the leading dot and the extension keep it out of every file list.
import { StorageError, basename, dirname, type FileEntry, type StorageAdapter } from './storage/types'

export interface Version { at: number; content: string; /** a name someone gave it, or why it was kept */ label?: string; /** kept by hand, so never thrown away */ named?: boolean }

/** how many backups are kept; versions are never thrown away */
const MOST = 30

export const dayOf = (at: number) => new Date(at).toDateString()

const logOf = (path: string) => `.versions/${path}.log`

export async function readVersions(store: StorageAdapter, path: string): Promise<Version[]> {
  try {
    const list = JSON.parse((await store.read(logOf(path))).content) as Version[]
    return Array.isArray(list) ? list.filter((v) => typeof v?.content === 'string' && typeof v.at === 'number') : []
  } catch (e) {
    if (e instanceof StorageError && e.code === 'notfound') return []
    throw e
  }
}

// one at a time, so two keeps cannot overwrite each other
let queue: Promise<unknown> = Promise.resolve()

/** The day's one automatic backup: what the process was before the first change made that day. */
export async function keepBackup(store: StorageAdapter, path: string, content: string): Promise<boolean> {
  const today = dayOf(Date.now())
  if ((await readVersions(store, path)).some((v) => !v.named && v.label === DAILY && dayOf(v.at) === today)) return false
  return keepVersion(store, path, content, DAILY)
}
const DAILY = 'Daily backup'

/** Keeps a state, newest first: a version when `named`, otherwise a backup (not kept twice over). */
export function keepVersion(store: StorageAdapter, path: string, content: string, label?: string, named = false): Promise<boolean> {
  const run = queue.then(async () => {
    const list = await readVersions(store, path)
    if (!named && list[0]?.content === content) return false
    list.unshift({ at: Date.now(), content, ...(label ? { label } : {}), ...(named ? { named } : {}) })
    let spare = list.filter((v) => !v.named).length - MOST
    for (let i = list.length - 1; i >= 0 && spare > 0; i--) if (!list[i]!.named) (list.splice(i, 1), spare--)
    await store.write(logOf(path), JSON.stringify(list), { overwrite: true })
    return true
  })
  queue = run.catch(() => undefined)
  return run
}

/** Dated copies brought in with an import: history/<date>/<same file name>, beside the process. */
export function importedVersions(entries: FileEntry[], path: string): { date: string; path: string }[] {
  const folder = dirname(path)
  const start = `${folder ? `${folder}/` : ''}history/`
  return entries
    .filter((e) => e.path.startsWith(start) && basename(e.path) === basename(path))
    .map((e) => ({ date: e.path.slice(start.length).split('/')[0]!, path: e.path }))
    .sort((a, b) => b.date.localeCompare(a.date))
}
