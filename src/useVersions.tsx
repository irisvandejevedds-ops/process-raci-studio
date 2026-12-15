// The version history of the open process: reading and writing the history file that sits beside it,
// working out whether the process counts as published, publishing, and notes on the change log.
//   - A folder on this computer and a GitHub repository keep every version, in name.raci-history.json beside the process.
//     On GitHub that file is committed like any other, so the history lives in the repository.
//   - This browser keeps the newest two versions, enough to compare with the one before.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { buildLog, diffAgainst, type LogEntry } from './changelog'
import { indexDiff, type DiffIndex, type ProcessDiff } from './diff'
import { GitHubAdapter } from './storage/github'
import { LocalDirectoryAdapter } from './storage/local'
import { ConflictError, describeError, type StorageAdapter } from './storage/types'
import type { ProcessFile } from './types'
import {
  blankHistory, historyPathFor, parseHistory, publish as publishVersion, serializeHistory, setNote as setNoteIn, setVersionNote, statusOf, trimHistory,
  type HistoryFile, type NoteScope, type VersionContext, type VersionEntry, type VersionStatus,
} from './versions'
import { useKit } from './ui/kit'

/** This browser keeps the newest two versions: enough to see what changed since the one before. */
export const BROWSER_KEEPS = 2

const MAIN_NAMES = ['main', 'master', 'trunk']
const isMissing = (e: unknown) => (e as { code?: string })?.code === 'notfound' || (e instanceof DOMException && e.name === 'NotFoundError')

export interface Changes {
  base?: VersionEntry
  diff: ProcessDiff
  index: DiffIndex
  /** wip: red, the changes are not published. published: green. */
  tone: 'wip' | 'published'
}

export interface VersionsApi {
  /** The history has been read for the open process */
  ready: boolean
  history: HistoryFile
  status: VersionStatus
  ctx: VersionContext
  /** The branch the process is on when it is not the main one */
  branch?: string
  /** How many versions this store keeps, when it is not all of them */
  keeps?: number
  /** The history file exists but could not be read or does not belong to this process. It is not shown, and not overwritten without asking. */
  problem?: string
  busy: boolean
  /** The change log, newest first. Empty unless asked for. */
  log: LogEntry[]
  canPublish: boolean
  /** Asks what changed, saves the process if needed, and records it as the next version. */
  publish(): Promise<boolean>
  setNote(scope: NoteScope, key: string, text: string): Promise<boolean>
  setPublishNote(n: number, text: string): Promise<boolean>
  /** The changes since a version, or since the previous one */
  changes(baseN?: number): Changes
  /** The process as it was in a version, ready to be made the current one */
  restore(n: number): ProcessFile | undefined
  /** Where to merge the branch, and where to see every commit of this file (GitHub only) */
  links: { merge?: string; commits?: string }
  reload(): Promise<void>
}

interface Args {
  adapter: StorageAdapter | null
  /** where the open process is, or will be saved */
  path?: string
  open: boolean
  file: ProcessFile
  readOnly: boolean
  ensureSaved(opts?: { message?: string }): Promise<{ path: string; doc: ProcessFile } | null>
  /** build the change log (the Versions panel is showing) */
  wantLog: boolean
}

export function useVersions({ adapter, path, open, file, readOnly, ensureSaved, wantLog }: Args): VersionsApi {
  const kit = useKit()
  const [history, setHistory] = useState<HistoryFile>(() => blankHistory(''))
  const [trunk, setTrunk] = useState<HistoryFile>()
  const [branch, setBranch] = useState<{ name: string; wip: boolean }>()
  const [problem, setProblem] = useState<string>()
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  const live = useRef({ adapter, path, file, history })
  live.current = { adapter, path, file, history }
  const rev = useRef<string | undefined>(undefined)
  /** the history file is there (its revision may be unknown) */
  const exists = useRef(false)
  const foreign = useRef(false)
  const loadedFor = useRef<string | undefined>(undefined)
  const token = useRef(0)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const clear = useCallback(() => {
    token.current++
    rev.current = undefined
    exists.current = false
    foreign.current = false
    loadedFor.current = undefined
    setHistory(blankHistory(''))
    setTrunk(undefined)
    setBranch(undefined)
    setProblem(undefined)
    setReady(false)
  }, [])

  /** Reads the history beside the process. A missing file is an empty history, not a problem. */
  const readOwn = useCallback(async (ad: StorageAdapter, at: string, id: string): Promise<{ h: HistoryFile; problem?: string }> => {
    rev.current = undefined
    exists.current = false
    foreign.current = false
    try {
      const r = await ad.read(historyPathFor(at))
      rev.current = r.revision
      exists.current = true
      const h = parseHistory(r.content)
      if (h.process !== id) {
        foreign.current = true
        return { h: blankHistory(id), problem: `The history file beside this process belongs to another process (${h.process}), so it is not shown.` }
      }
      return { h }
    } catch (e) {
      if (isMissing(e)) return { h: blankHistory(id) }
      // a file that is there but cannot be read is never written over
      return { h: blankHistory(id), problem: `The version history could not be read: ${describeError(e)}` }
    }
  }, [])

  // ---- reading ----

  useEffect(() => {
    if (!adapter || !open || !path) {
      clear()
      return
    }
    const t = ++token.current
    setReady(false)
    void (async () => {
      const own = await readOwn(adapter, path, live.current.file.id)
      let where: { name: string; wip: boolean } | undefined
      let main: HistoryFile | undefined
      if (adapter instanceof GitHubAdapter) {
        if (!adapter.onDefaultBranch) {
          where = { name: adapter.branch, wip: true }
          // the default branch's own history says what has been published
          main = await adapter.readAt(historyPathFor(path), adapter.defaultBranch).then((r) => parseHistory(r.content), (e) => (isMissing(e) ? blankHistory(live.current.file.id) : undefined))
        }
      } else if (adapter instanceof LocalDirectoryAdapter) {
        const g = await adapter.gitBranch()
        if (g?.branch) {
          const wip = g.main ? g.branch !== g.main : !MAIN_NAMES.includes(g.branch)
          if (wip) where = { name: g.branch, wip: true }
        }
      }
      if (t !== token.current) return
      loadedFor.current = path
      setHistory(own.h)
      setProblem(own.problem)
      setTrunk(main)
      setBranch(where)
      setReady(true)
    })()
  }, [adapter, path, open, reloadKey, clear, readOwn])

  // a folder that is a git clone can change branch outside the app
  useEffect(() => {
    if (!(adapter instanceof LocalDirectoryAdapter) || !open) return
    const look = async () => {
      if (document.visibilityState !== 'visible') return
      const g = await adapter.gitBranch()
      const wip = !!g?.branch && (g.main ? g.branch !== g.main : !MAIN_NAMES.includes(g.branch))
      setBranch((cur) => (wip ? (cur?.name === g!.branch ? cur : { name: g!.branch!, wip: true }) : cur ? undefined : cur))
    }
    window.addEventListener('focus', look)
    return () => window.removeEventListener('focus', look)
  }, [adapter, open])

  const ctx: VersionContext = useMemo(() => (branch ? { branchWip: true, branch: branch.name, ...(trunk ? { trunk } : {}) } : {}), [branch, trunk])
  const status = useMemo(() => statusOf(history, file, ctx), [history, file, ctx])
  const log = useMemo(() => (wantLog && ready ? buildLog(history, file, ctx) : []), [wantLog, ready, history, file, ctx])

  // ---- writing ----

  const write = useCallback(async (at: string, next: HistoryFile, message: string) => {
    const ad = live.current.adapter!
    const keep = ad.kind === 'browser' || ad.kind === 'memory' ? BROWSER_KEEPS : undefined
    const out = keep ? trimHistory(next, keep) : next
    const res = await ad.write(historyPathFor(at), serializeHistory(out), { message, ...(rev.current !== undefined ? { revision: rev.current } : exists.current ? { overwrite: true } : {}) })
    rev.current = res.revision
    exists.current = true
    foreign.current = false
    live.current.history = out
    loadedFor.current = at
    setHistory(out)
    setProblem(undefined)
  }, [])

  /** Changes the history and stores it, one change at a time. If the file was changed elsewhere meanwhile, reads it again and applies the change to that. */
  const mutate = useCallback((at: string, id: string, change: (h: HistoryFile) => HistoryFile, message: string): Promise<boolean> => {
    const run = queue.current.then(async () => {
      const ad = live.current.adapter
      if (!ad) return false
      setBusy(true)
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          // a path this history was not read for (the process was just saved under a new name) starts empty
          if (loadedFor.current !== at && attempt === 0) {
            const own = await readOwn(ad, at, id)
            live.current.history = own.h
          }
          const base = live.current.history
          const next = change(base)
          if (next === base) return true
          try {
            await write(at, next, message)
            return true
          } catch (e) {
            if (e instanceof ConflictError && attempt === 0) {
              const own = await readOwn(ad, at, id)
              live.current.history = own.h
              setHistory(own.h)
              continue
            }
            kit.toast(`Could not save the version history: ${describeError(e)}`, 'error')
            return false
          }
        }
        return false
      } finally {
        setBusy(false)
      }
    })
    queue.current = run.catch(() => undefined)
    return run
  }, [kit, readOwn, write])

  const publish = useCallback(async (): Promise<boolean> => {
    const { adapter: ad, path: at, file: now, history: h } = live.current
    if (!ad || !at || readOnly) return false
    const st = statusOf(h, now, ctx)
    const next = st.state === 'draft' ? st.number : st.number + 1
    const side = branch ? ` You are on the branch ${branch.name}, so it counts as published once that branch is merged into ${ad instanceof GitHubAdapter ? ad.defaultBranch : 'main'}.` : ''
    const note = await kit.prompt({
      title: `Publish version ${next}`,
      label: 'What changed? (optional)',
      value: '',
      ok: 'Publish',
      hint: <>The process is saved first. Version {next} keeps a full copy of it, so you can always see what it looked like and what changed.{side}</>,
    })
    if (note === null) return false
    if (foreign.current) {
      const answer = await kit.confirm({
        title: 'Replace the history beside this process?',
        body: <p>The history file there belongs to a different process. Publishing writes a new history over it.</p>,
        actions: [{ label: 'Replace it', value: 'ok', danger: true }, { label: 'Cancel', value: 'cancel', primary: true }],
      })
      if (answer !== 'ok') return false
    }
    const message = `Publish v${next}${note.trim() ? `: ${note.trim()}` : ''}`
    const saved = await ensureSaved({ message })
    if (!saved) return false
    let published = false
    const ok = await mutate(saved.path, saved.doc.id, (hist) => {
      const out = publishVersion(hist, saved.doc, { at: new Date().toISOString(), note })
      published = !!out.entry
      return out.entry ? out.history : hist
    }, `${message} of ${saved.doc.name ?? saved.doc.id}`)
    if (!ok) return false
    kit.toast(published ? `Published version ${next}.${branch ? ` It counts as published once ${branch.name} is merged.` : ''}` : 'Nothing has changed since the last version.', published ? 'success' : 'info')
    return true
  }, [kit, ensureSaved, mutate, ctx, branch, readOnly])

  const withPath = useCallback(
    (change: (h: HistoryFile) => HistoryFile, message: string): Promise<boolean> => {
      const { path: at, file: now } = live.current
      if (!at || readOnly) return Promise.resolve(false)
      return mutate(at, now.id, change, message)
    },
    [mutate, readOnly],
  )

  const setNote = useCallback(
    (scope: NoteScope, key: string, text: string) => withPath((h) => setNoteIn(h, scope, key, text), `Note on ${scope === 'draft' ? 'the work in progress' : `v${scope}`} of ${live.current.file.name ?? live.current.file.id}`),
    [withPath],
  )
  const setPublishNote = useCallback(
    (n: number, text: string) => withPath((h) => setVersionNote(h, n, text), `Change the note of v${n} of ${live.current.file.name ?? live.current.file.id}`),
    [withPath],
  )

  const changes = useCallback(
    (baseN?: number): Changes => {
      const { base, diff } = diffAgainst(history, file, ctx, baseN)
      return { base, diff, index: indexDiff(diff), tone: status.state === 'draft' ? 'wip' : 'published' }
    },
    [history, file, ctx, status.state],
  )

  const restore = useCallback((n: number) => history.versions.find((v) => v.n === n)?.doc, [history])

  const links = useMemo(() => {
    if (adapter instanceof GitHubAdapter) return { merge: adapter.compareUrl(), commits: path ? adapter.commitsUrl(path) : undefined }
    return {}
  }, [adapter, path])

  const reload = useCallback(async () => setReloadKey((k) => k + 1), [])

  return {
    ready,
    history,
    status,
    ctx,
    branch: branch?.name,
    keeps: adapter && (adapter.kind === 'browser' || adapter.kind === 'memory') ? BROWSER_KEEPS : undefined,
    problem,
    busy,
    log,
    canPublish: !!adapter && open && !readOnly && !!path && !problem?.includes('could not be read'),
    publish,
    setNote,
    setPublishNote,
    changes,
    restore,
    links,
    reload,
  }
}
