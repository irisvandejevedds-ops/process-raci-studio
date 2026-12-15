// Looking at processes through a role or a person: what they take part in, and which records they use.
// Pure. Works on one process (with the roles of that process) or across all of them (with workspace roles).
import { flowOrder, hasRaci, lettersFor } from './model'
import { platformLabel, platformOf } from './attachments'
import { crossLinks, linksOf, type Catalog } from './catalog'
import type { Letter, Person, ProcessFile, Role, Step, WorkspaceFile } from './types'
import { groupOf, groupPath, peopleForProcessRole, workspaceRoleFor } from './workspace'

/** Whom to look through: one role, or one person (who stands for all the roles they fill). */
export type Viewer = { kind: 'role'; id: string } | { kind: 'person'; id: string }

export const RACI_ORDER: Letter[] = ['R', 'A', 'C', 'I']
export const sameViewer = (a: Viewer | undefined, b: Viewer | undefined) => a?.kind === b?.kind && a?.id === b?.id
export const viewerValue = (v: Viewer | undefined) => (v ? `${v.kind}:${v.id}` : '')
export function parseViewer(value: string): Viewer | undefined {
  const at = value.indexOf(':')
  const kind = value.slice(0, at)
  return at > 0 && (kind === 'role' || kind === 'person') ? { kind, id: value.slice(at + 1) } : undefined
}

// ---- one process ----

/** The roles of this process that a viewer stands for. A person stands for every role they fill that this process uses. */
export function processRoleIds(file: ProcessFile, ws: WorkspaceFile, v: Viewer): string[] {
  if (v.kind === 'role') return file.roles.some((r) => r.id === v.id) ? [v.id] : []
  const person = ws.people.find((p) => p.id === v.id)
  if (!person) return []
  return file.roles.filter((r) => {
    const shared = workspaceRoleFor(ws, r)
    return !!shared && person.roles.includes(shared.id)
  }).map((r) => r.id)
}

/** What the viewer is called, for headings. */
export function viewerName(file: ProcessFile | undefined, ws: WorkspaceFile, v: Viewer): string {
  if (v.kind === 'person') return ws.people.find((p) => p.id === v.id)?.name ?? v.id
  return file?.roles.find((r) => r.id === v.id)?.name ?? ws.roles.find((r) => r.id === v.id)?.name ?? v.id.replace(/^~/, '')
}

export interface Involvement {
  step: Step
  /** In R, A, C, I order */
  letters: Letter[]
  /** What the viewer may do with a document */
  access?: 'editors' | 'readers'
}

/** Whether a role id is among the given ones, and how it takes part in a step. */
export function takesPart(step: Step, roleIds: Iterable<string>): Involvement | undefined {
  const ids = [...roleIds]
  const letters = RACI_ORDER.filter((l) => ids.some((id) => lettersFor(step, id).includes(l)))
  const access = ids.some((id) => step.access?.editors?.includes(id)) ? 'editors' : ids.some((id) => step.access?.readers?.includes(id)) ? 'readers' : undefined
  return letters.length || access ? { step, letters, ...(access ? { access } : {}) } : undefined
}

/** The steps of a process that the roles take part in, in the order the process flows. */
export function involvement(file: ProcessFile, roleIds: Iterable<string>): Involvement[] {
  const ids = [...roleIds]
  if (!ids.length) return []
  return flowOrder(file).filter((s) => hasRaci(s) || s.access).map((s) => takesPart(s, ids)).filter((x): x is Involvement => !!x)
}

// ---- all processes ----

/** A key that means the same role in every process: the shared role's id, or the lower-case name when no shared role matches. */
export const roleKey = (ws: WorkspaceFile, r: Role): string => workspaceRoleFor(ws, r)?.id ?? `~${r.name.trim().toLowerCase()}`

export interface RoleOption { key: string; name: string; shared: boolean; processes: number }

/** Every role there is: the shared ones first, in their order, then roles that only some processes use. */
export function roleOptions(ws: WorkspaceFile, files: ProcessFile[]): RoleOption[] {
  const out = new Map<string, RoleOption>(ws.roles.map((r) => [r.id, { key: r.id, name: r.name, shared: true, processes: 0 }]))
  for (const f of files) {
    const seen = new Set<string>()
    for (const r of f.roles) {
      const key = roleKey(ws, r)
      if (!out.has(key)) out.set(key, { key, name: r.name, shared: false, processes: 0 })
      if (!seen.has(key)) (seen.add(key), out.get(key)!.processes++)
    }
  }
  const all = [...out.values()]
  return [...all.filter((o) => o.shared), ...all.filter((o) => !o.shared).sort((a, b) => a.name.localeCompare(b.name))]
}

/** The role keys a viewer stands for. A person stands for the shared roles they fill. */
export function viewerKeys(ws: WorkspaceFile, v: Viewer): Set<string> {
  return v.kind === 'person' ? new Set(ws.people.find((p) => p.id === v.id)?.roles ?? []) : new Set([v.id])
}

/** The roles of a process that belong to those keys. */
export const roleIdsForKeys = (file: ProcessFile, ws: WorkspaceFile, keys: Set<string>): string[] => file.roles.filter((r) => keys.has(roleKey(ws, r))).map((r) => r.id)

export interface Reach {
  process: ProcessFile
  path: string
  steps: Involvement[]
}

/** Every process the viewer takes part in, with the steps. Processes that cannot be read are left out. */
export function reachOf(cat: Catalog, ws: WorkspaceFile, v: Viewer): Reach[] {
  const keys = viewerKeys(ws, v)
  const out: Reach[] = []
  for (const e of cat.byId.values()) {
    const ids = roleIdsForKeys(e.file!, ws, keys)
    const steps = involvement(e.file!, ids)
    if (steps.length) out.push({ process: e.file!, path: e.path, steps })
  }
  return out.sort((a, b) => (a.process.name ?? a.process.id).localeCompare(b.process.name ?? b.process.id))
}

/** How many times each role is Responsible, Accountable, Consulted or Informed, across every process. */
export function totalsByRole(cat: Catalog, ws: WorkspaceFile): Map<string, Record<Letter, number> & { processes: number }> {
  const out = new Map<string, Record<Letter, number> & { processes: number }>()
  for (const e of cat.byId.values()) {
    const touched = new Set<string>()
    for (const s of e.file!.nodes) {
      for (const l of RACI_ORDER) for (const id of s.raci?.[l] ?? []) {
        const role = e.file!.roles.find((r) => r.id === id)
        if (!role) continue
        const key = roleKey(ws, role)
        const row = out.get(key) ?? { R: 0, A: 0, C: 0, I: 0, processes: 0 }
        row[l]++
        out.set(key, row)
        touched.add(key)
      }
    }
    for (const key of touched) out.get(key)!.processes++
  }
  return out
}

// ---- records ----

export interface RecordLocation { id: string; title: string; url: string; platform: string }
export interface RecordRow {
  /** Unique within the list */
  key: string
  process: { id: string; name: string; path?: string }
  step: { id: string; label: string; type: string }
  /** A document step, or a link or file kept on another kind of step */
  kind: 'document' | 'link'
  title: string
  locations: RecordLocation[]
  responsible: Role[]
  accountable: Role[]
  editors: Role[]
  /** Read-only: allowed to read but not edit */
  readers: Role[]
  people: { responsible: Person[]; editors: Person[]; readers: Person[] }
}

const where = (s: Step): RecordLocation[] => (s.attachments ?? []).map((a) => ({ id: a.id, title: a.title, url: a.url, platform: platformOf(a) }))

const uniquePeople = (ws: WorkspaceFile, roles: Role[]): Person[] => {
  const seen = new Map<string, Person>()
  for (const r of roles) for (const p of peopleForProcessRole(ws, r)) seen.set(p.id, p)
  return [...seen.values()]
}

/**
 * The records of a process: each document step, and optionally the links and files kept on the other steps.
 * Responsible and Accountable come from the RACI; editors and read-only users from the document's access list.
 */
export function recordRows(file: ProcessFile, ws: WorkspaceFile, opts: { links?: boolean; path?: string } = {}): RecordRow[] {
  const role = (id: string) => file.roles.find((r) => r.id === id)
  const roles = (ids: string[] | undefined) => (ids ?? []).map(role).filter((r): r is Role => !!r)
  const proc = { id: file.id, name: file.name ?? file.id, path: opts.path }
  const rows: RecordRow[] = []
  for (const s of flowOrder(file)) {
    const responsible = roles(s.raci?.R)
    const accountable = roles(s.raci?.A)
    const stepRef = { id: s.id, label: s.label || s.id, type: s.type }
    if (s.type === 'document') {
      const editors = roles(s.access?.editors)
      const readers = roles(s.access?.readers).filter((r) => !editors.includes(r))
      rows.push({
        key: `${file.id}/${s.id}`, process: proc, step: stepRef, kind: 'document', title: s.label || s.id, locations: where(s),
        responsible, accountable, editors, readers,
        people: { responsible: uniquePeople(ws, responsible), editors: uniquePeople(ws, editors), readers: uniquePeople(ws, readers) },
      })
    } else if (opts.links) {
      for (const a of s.attachments ?? []) {
        rows.push({
          key: `${file.id}/${s.id}/${a.id}`, process: proc, step: stepRef, kind: 'link', title: a.title, locations: [{ id: a.id, title: a.title, url: a.url, platform: platformOf(a) }],
          responsible, accountable, editors: [], readers: [],
          people: { responsible: uniquePeople(ws, responsible), editors: [], readers: [] },
        })
      }
    }
  }
  return rows
}

export type Relation = 'responsible' | 'accountable' | 'editor' | 'reader'
export const RELATION_NAMES: Record<Relation, string> = { responsible: 'Responsible', accountable: 'Accountable', editor: 'Can edit', reader: 'Can read' }

/** How the viewer's roles relate to a record, strongest first. Empty when they have nothing to do with it. */
export function relations(row: RecordRow, isMine: (r: Role) => boolean): Relation[] {
  const out: Relation[] = []
  if (row.responsible.some(isMine)) out.push('responsible')
  if (row.accountable.some(isMine)) out.push('accountable')
  if (row.editors.some(isMine)) out.push('editor')
  if (row.readers.some(isMine)) out.push('reader')
  return out
}

/** Records every process has, in the order of the catalog. */
export function allRecordRows(cat: Catalog, ws: WorkspaceFile, opts: { links?: boolean } = {}): RecordRow[] {
  return [...cat.byId.values()].flatMap((e) => recordRows(e.file!, ws, { ...opts, path: e.path }))
}

/** Rows containing the text in the title, process, step, place, role or person. */
export function searchRows(rows: RecordRow[], text: string): RecordRow[] {
  const needle = text.trim().toLowerCase()
  if (!needle) return rows
  return rows.filter((r) => {
    const hay = [
      r.title, r.process.name, r.step.label,
      ...r.locations.flatMap((l) => [l.title, l.url, l.platform]),
      ...[...r.responsible, ...r.accountable, ...r.editors, ...r.readers].map((x) => x.name),
      ...[...r.people.responsible, ...r.people.editors, ...r.people.readers].map((p) => p.name),
    ]
    return hay.some((h) => h.toLowerCase().includes(needle))
  })
}

const names = (list: { name: string }[]) => list.map((x) => x.name).join('; ')

/** The register as a table of text: one row per record, ready to become a CSV file. */
export function recordsTable(rows: RecordRow[], opts: { process?: boolean } = {}): string[][] {
  const head = [...(opts.process === false ? [] : ['Process']), 'Record', 'Kind', 'Step', 'Responsible', 'Accountable', 'Responsible people', 'Where kept', 'Address', 'Can edit', 'Editor people', 'Read only', 'Reader people']
  return [head, ...rows.map((r) => [
    ...(opts.process === false ? [] : [r.process.name]),
    r.title, r.kind === 'document' ? 'Document' : 'Link', r.step.label,
    names(r.responsible), names(r.accountable), names(r.people.responsible),
    r.locations.map((l) => platformLabel(l.platform)).join('; '), r.locations.map((l) => l.url).join('; '),
    names(r.editors), names(r.people.editors), names(r.readers), names(r.people.readers),
  ])]
}

// ---- tables for the all-processes views ----

/** What one viewer takes part in, as a table: one row per step. */
export function reachTable(reach: Reach[]): string[][] {
  const head = ['Process', 'Step', 'Type', 'Lane', 'Responsible', 'Accountable', 'Consulted', 'Informed', 'Document access']
  const rows = reach.flatMap((r) => r.steps.map((i) => [
    r.process.name ?? r.process.id,
    i.step.label || i.step.id,
    i.step.type,
    r.process.lanes?.find((l) => l.id === i.step.lane)?.name ?? '',
    ...RACI_ORDER.map((l) => (i.letters.includes(l) ? l : '')),
    i.access === 'editors' ? 'Can edit' : i.access === 'readers' ? 'Can read' : '',
  ]))
  return [head, ...rows]
}

/** How often each role is Responsible, Accountable, Consulted or Informed across all processes, with the people who fill it. */
export function totalsTable(cat: Catalog, ws: WorkspaceFile): string[][] {
  const totals = totalsByRole(cat, ws)
  const options = roleOptions(ws, [...cat.byId.values()].map((e) => e.file!))
  return [
    ['Role', 'Shared role', 'Responsible', 'Accountable', 'Consulted', 'Informed', 'Processes', 'People'],
    ...options.map((o) => {
      const t = totals.get(o.key)
      return [o.name, o.shared ? 'Yes' : 'No', String(t?.R ?? 0), String(t?.A ?? 0), String(t?.C ?? 0), String(t?.I ?? 0), String(t?.processes ?? 0), ws.people.filter((p) => p.roles.includes(o.key)).map((p) => p.name).join('; ')]
    }),
  ]
}

export interface ProcessRow {
  id: string
  name: string
  path: string
  /** Where it sits in the groups, such as "Finance / Month end" */
  group: string
  steps: number
  roles: number
  documents: number
  links: number
  handoffsOut: number
  handoffsIn: number
}

/** One row per readable process, with the group it is in and how it connects to other processes. */
export function processRows(cat: Catalog, ws: WorkspaceFile): ProcessRow[] {
  return [...cat.byId.values()].map((e) => {
    const f = e.file!
    const g = groupOfProcess(ws, f.id)
    const { outgoing, incoming } = linksOf(cat, f.id)
    return {
      id: f.id,
      name: f.name ?? f.id,
      path: e.path,
      group: g,
      steps: f.nodes.length,
      roles: f.roles.length,
      documents: f.nodes.filter((n) => n.type === 'document').length,
      links: f.nodes.reduce((n, s) => n + (s.attachments?.length ?? 0), 0),
      handoffsOut: outgoing.length,
      handoffsIn: incoming.length,
    }
  }).sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name))
}

/** "Finance / Month end" for a process, or an empty string when it is in no group. */
export function groupOfProcess(ws: WorkspaceFile, processId: string): string {
  const g = groupOf(ws, processId)
  return g ? groupPath(ws, g.id).join(' / ') : ''
}

export function processesTable(rows: ProcessRow[]): string[][] {
  return [
    ['Process', 'Group', 'File', 'Steps', 'Roles', 'Documents', 'Links and files', 'Hand-offs out', 'Hand-offs in'],
    ...rows.map((r) => [r.name, r.group, r.path, String(r.steps), String(r.roles), String(r.documents), String(r.links), String(r.handoffsOut), String(r.handoffsIn)]),
  ]
}

/** The links between processes as a table: from where, to where, and what is handed over. */
export function connectionsTable(cat: Catalog): string[][] {
  const name = (id: string) => cat.byId.get(id)?.file?.name ?? id
  const step = (pid: string, sid: string | undefined) => (sid ? cat.byId.get(pid)?.file?.nodes.find((n) => n.id === sid)?.label ?? sid : '')
  return [
    ['From process', 'From step', 'Kind', 'To process', 'To step', 'Handed over', 'Found'],
    ...crossLinks(cat).map((l) => [name(l.from.process), step(l.from.process, l.from.step), l.kind === 'handoff' ? 'Hand-off' : 'Sub-process', name(l.to.process), step(l.to.process, l.to.step), l.label ?? '', l.found ? 'Yes' : 'No']),
  ]
}
