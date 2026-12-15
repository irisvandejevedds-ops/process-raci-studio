// Version history of a process, kept as snapshots. Pure: the history is a value, and every function returns a new one.
// Where the history is kept (a file beside the process, git commits) is the storage layer's business.
import { diffProcess, type ProcessDiff } from './diff'
import type { ProcessFile } from './types'

/** One published version: a full copy of the process as it was when published. */
export interface VersionEntry {
  /** 1, 2, 3 … never reused */
  n: number
  /** When it was published, ISO 8601 */
  at: string
  note?: string
  doc: ProcessFile
}

export interface HistoryFile {
  schemaVersion: 1
  kind: 'history'
  /** The id of the process these belong to */
  process: string
  /** Oldest first */
  versions: VersionEntry[]
}

export const HISTORY_EXT = /\.raci-history\.json$/i
export const isHistoryPath = (p: string) => HISTORY_EXT.test(p)
/** Versions of a.raci.json live in a.raci-history.json beside it. */
export const historyPathFor = (processPath: string) => `${processPath.replace(/\.raci\.json$/i, '')}.raci-history.json`

export const blankHistory = (process: string): HistoryFile => ({ schemaVersion: 1, kind: 'history', process, versions: [] })

export const latestVersion = (h: HistoryFile): VersionEntry | undefined => h.versions[h.versions.length - 1]

const canon = (f: ProcessFile) => JSON.stringify(f)
/** True when two process files hold the same content, whatever order their keys came in. */
export const sameProcess = (a: ProcessFile, b: ProcessFile) => canon(sortKeys(a)) === canon(sortKeys(b))
function sortKeys(v: unknown): ProcessFile {
  const walk = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(walk) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, walk((x as Record<string, unknown>)[k])])) : x
  return walk(v) as ProcessFile
}

export type VersionState = 'published' | 'draft'

export interface VersionStatus {
  /** published: the process is exactly the latest published version. draft: it has changes since (work in progress). */
  state: VersionState
  /** The number this process is, or will become when published */
  number: number
  /** "v3", or "v4 · WIP" */
  label: string
  /** The latest published version, when there is one */
  published?: VersionEntry
}

export function statusOf(h: HistoryFile, doc: ProcessFile): VersionStatus {
  const last = latestVersion(h)
  if (last && sameProcess(last.doc, doc)) return { state: 'published', number: last.n, label: `v${last.n}`, published: last }
  const number = (last?.n ?? 0) + 1
  return { state: 'draft', number, label: `v${number} · WIP`, published: last }
}

/** The version to compare with: for a draft, the last published one; for a published one, the one before it. */
export function previousVersion(h: HistoryFile, doc: ProcessFile): VersionEntry | undefined {
  const st = statusOf(h, doc)
  if (st.state === 'draft') return st.published
  return h.versions[h.versions.length - 2]
}

export function diffAgainstPrevious(h: HistoryFile, doc: ProcessFile): { base: VersionEntry | undefined; diff: ProcessDiff } {
  const base = previousVersion(h, doc)
  return { base, diff: diffProcess(base?.doc, doc) }
}

/** Publishes the process as the next version. Returns the same history when nothing changed since the last one. */
export function publish(h: HistoryFile, doc: ProcessFile, opts: { at: string; note?: string }): { history: HistoryFile; entry?: VersionEntry } {
  const last = latestVersion(h)
  if (last && sameProcess(last.doc, doc)) return { history: h }
  const entry: VersionEntry = { n: (last?.n ?? 0) + 1, at: opts.at, ...(opts.note?.trim() ? { note: opts.note.trim() } : {}), doc: structuredClone(doc) }
  return { history: { ...h, process: doc.id, versions: [...h.versions, entry] }, entry }
}

/** Keeps only the newest `keep` versions (the browser store keeps two: enough to compare). */
export function trimHistory(h: HistoryFile, keep: number): HistoryFile {
  return h.versions.length <= keep ? h : { ...h, versions: h.versions.slice(h.versions.length - keep) }
}

/** The process as it was in an earlier version, as a draft to compare or to start again from. */
export const versionDoc = (h: HistoryFile, n: number): ProcessFile | undefined => h.versions.find((v) => v.n === n)?.doc

// ---- files ----

export function serializeHistory(h: HistoryFile): string {
  const out = {
    schemaVersion: 1,
    kind: 'history',
    process: h.process,
    versions: h.versions.map((v) => ({ n: v.n, at: v.at, ...(v.note ? { note: v.note } : {}), doc: v.doc })),
  }
  return JSON.stringify(out, null, 2) + '\n'
}

export function parseHistory(text: string): HistoryFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Not valid JSON')
  }
  const d = data as Partial<HistoryFile> | null
  const problems: string[] = []
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Not a history file')
  if (d.schemaVersion !== 1) problems.push(d.schemaVersion === undefined ? 'Missing schemaVersion' : `Unsupported schemaVersion ${JSON.stringify(d.schemaVersion)}`)
  if (d.kind !== 'history') problems.push('This is not a history file (kind must be "history")')
  if (typeof d.process !== 'string' || !d.process) problems.push('Missing the process id')
  if (!Array.isArray(d.versions)) problems.push('"versions" must be a list')
  else {
    const seen = new Set<number>()
    d.versions.forEach((v, i) => {
      if (!v || typeof v !== 'object') return void problems.push(`Version ${i + 1} is not an object`)
      if (!Number.isInteger(v.n) || v.n < 1) problems.push(`Version ${i + 1} needs a number from 1 up`)
      else if (seen.has(v.n)) problems.push(`Duplicate version ${v.n}`)
      else if (i > 0 && v.n <= d.versions![i - 1].n) problems.push(`Version ${v.n} is out of order`)
      seen.add(v.n)
      if (typeof v.at !== 'string' || Number.isNaN(Date.parse(v.at))) problems.push(`Version ${v.n} needs a date`)
      if (!v.doc || typeof v.doc !== 'object' || (v.doc as ProcessFile).schemaVersion !== 1 || !Array.isArray((v.doc as ProcessFile).nodes)) problems.push(`Version ${v.n} does not hold a process`)
    })
  }
  if (problems.length) throw new Error(problems.slice(0, 5).join('. '))
  return d as HistoryFile
}
