// A list of every process in the workspace, read once and kept. Hand-offs between processes, groups and
// the all-processes views work from it. Pure: reading the files is the job of the studio.
import type { ProcessFile, Step } from './types'
import type { ProcessLookup } from './validate'

export interface CatalogEntry {
  path: string
  /** What the store said when the file was read, to tell when it must be read again */
  revision?: string
  file?: ProcessFile
  /** Why the file could not be used */
  problem?: string
}

export interface Catalog {
  /** In path order */
  entries: CatalogEntry[]
  /** Readable processes by the id inside the file. When two files claim one id, the first path wins. */
  byId: Map<string, CatalogEntry>
  /** Ids claimed by more than one file, with every file that claims them */
  duplicates: Map<string, CatalogEntry[]>
}

export const EMPTY_CATALOG: Catalog = { entries: [], byId: new Map(), duplicates: new Map() }

/**
 * Builds the catalog from what was read. `live` is the process open in the editor, as it is now:
 * it replaces the copy read from the store, so a change shows up before it is saved.
 */
export function buildCatalog(read: CatalogEntry[], live?: { path?: string; file: ProcessFile }): Catalog {
  const entries = read.map((e) => (live?.path === e.path ? { ...e, file: live.file, problem: undefined } : e))
  if (live && !entries.some((e) => e.path === live.path)) entries.push({ path: live.path ?? `(not saved) ${live.file.id}`, file: live.file })
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  const byId = new Map<string, CatalogEntry>()
  const claims = new Map<string, CatalogEntry[]>()
  for (const e of entries) {
    if (!e.file) continue
    claims.set(e.file.id, [...(claims.get(e.file.id) ?? []), e])
    if (!byId.has(e.file.id)) byId.set(e.file.id, e)
  }
  const duplicates = new Map([...claims].filter(([, list]) => list.length > 1))
  return { entries, byId, duplicates }
}

/** For validate(): finds another process by id. */
export const lookupFor = (cat: Catalog): ProcessLookup => (id) => cat.byId.get(id)?.file

export const processName = (e: CatalogEntry | undefined, fallback = '') => e?.file?.name ?? e?.file?.id ?? fallback
export const startsOf = (f: ProcessFile): Step[] => f.nodes.filter((n) => n.type === 'start')
export const documentsOf = (f: ProcessFile): Step[] => f.nodes.filter((n) => n.type === 'document')

/** Where a hand-off from this step may go: an end step to a start of another process, any step to a document of another process. */
export function handoffTargets(cat: Catalog, from: Step, selfId: string): { entry: CatalogEntry; file: ProcessFile; step: Step }[] {
  const out: { entry: CatalogEntry; file: ProcessFile; step: Step }[] = []
  for (const entry of cat.byId.values()) {
    const file = entry.file!
    if (file.id === selfId) continue
    for (const step of file.nodes) {
      if (step.type === 'document' || (from.type === 'end' && step.type === 'start')) out.push({ entry, file, step })
    }
  }
  return out
}

/** One reference from a step of one process to another process. */
export interface CrossLink {
  kind: 'subprocess' | 'handoff'
  from: { process: string; step: string }
  to: { process: string; step?: string }
  label?: string
  /** The process it points at is in the catalog */
  found: boolean
}

export function crossLinks(cat: Catalog): CrossLink[] {
  const out: CrossLink[] = []
  for (const entry of cat.byId.values()) {
    const file = entry.file!
    for (const step of file.nodes) {
      if (step.subprocess?.process) out.push({ kind: 'subprocess', from: { process: file.id, step: step.id }, to: { process: step.subprocess.process, step: step.subprocess.step }, found: cat.byId.has(step.subprocess.process) })
      for (const h of step.handoffs ?? []) out.push({ kind: 'handoff', from: { process: file.id, step: step.id }, to: { process: h.process, step: h.step }, label: h.label, found: cat.byId.has(h.process) })
    }
  }
  return out
}

/** What a process points at, and what points at it. References to itself are left out. */
export function linksOf(cat: Catalog, processId: string): { outgoing: CrossLink[]; incoming: CrossLink[] } {
  const all = crossLinks(cat).filter((l) => l.from.process !== l.to.process)
  return { outgoing: all.filter((l) => l.from.process === processId), incoming: all.filter((l) => l.to.process === processId) }
}

/** The other processes this one is connected to, in either direction, with how many links join them. */
export function neighbours(cat: Catalog, processId: string): { process: string; out: number; in: number }[] {
  const { outgoing, incoming } = linksOf(cat, processId)
  const map = new Map<string, { process: string; out: number; in: number }>()
  const at = (p: string) => map.get(p) ?? (map.set(p, { process: p, out: 0, in: 0 }), map.get(p)!)
  for (const l of outgoing) at(l.to.process).out++
  for (const l of incoming) at(l.from.process).in++
  return [...map.values()].sort((a, b) => (a.process < b.process ? -1 : 1))
}

/** True when the process names another process anywhere, so its checks need the catalog. */
export const hasProcessLinks = (f: ProcessFile): boolean => f.nodes.some((n) => !!n.subprocess?.process || !!n.handoffs?.length)
