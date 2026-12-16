// The change log: what changed in each version, as lines a person can read and attach a note to.
// Pure. The lines are worked out from the saved versions every time, so they can never disagree with the
// versions; only the notes are stored, each under its line's key.
import { diffProcess, summarizeDiff, type ChangeKind, type ProcessDiff } from './diff'
import { latestVersion, notesOf, previousVersion, statusOf, type HistoryFile, type NoteScope, type Notes, type VersionContext, type VersionEntry } from './versions'
import type { Letter, ProcessFile } from './types'

/** What a line is about, so an export can put a note on the right shape. */
export interface LineTarget { kind: 'step' | 'link' | 'lane' | 'role' | 'process'; id?: string }

export interface ChangeLine {
  /** Stable for the same change: step:check:label, link:e3, step:pay:raci:R:clerk. A note is stored under it. */
  key: string
  kind: ChangeKind
  target: LineTarget
  /** What it is about: a step name, "Check invoice → Approve", a role */
  subject: string
  /** What happened: "added", "label changed", "Responsible: AP Clerk added" */
  what: string
  from?: string
  to?: string
}

/** What happened, without saying what it happened to: "label changed (Check → Check invoice)" */
export const lineDetail = (l: ChangeLine) => `${l.what}${l.from !== undefined || l.to !== undefined ? ` (${l.from ?? 'empty'} → ${l.to ?? 'empty'})` : ''}`
export const lineText = (l: ChangeLine) => `${l.subject}: ${lineDetail(l)}`

const LETTER_WORD: Record<Letter, string> = { R: 'Responsible', A: 'Accountable', C: 'Consulted', I: 'Informed' }
const FIELD_WORD: Record<string, string> = { label: 'name', type: 'type', lane: 'lane', description: 'description', sla: 'time limit', notes: 'notes', source: 'from', target: 'to', condition: 'condition', roles: 'roles', department: 'department', color: 'colour', name: 'name' }
const word = (f: string) => FIELD_WORD[f] ?? f

/** Work out the lines for a change from `base` to `current`. With no base, one line says the process was created. */
export function changeLines(base: ProcessFile | undefined, current: ProcessFile, diff: ProcessDiff = diffProcess(base, current)): ChangeLine[] {
  const out: ChangeLine[] = []
  // names are looked up on the side the value belongs to: what a lane was called before, and what it is called now
  const nameIn = (doc: ProcessFile | undefined) => {
    const lanes = new Map((doc?.lanes ?? []).map((l) => [l.id, l.name]))
    const roles = new Map((doc?.roles ?? []).map((r) => [r.id, r.name]))
    const steps = new Map((doc?.nodes ?? []).map((n) => [n.id, n.label]))
    return { lane: (id: string) => lanes.get(id), role: (id: string) => roles.get(id), step: (id: string) => steps.get(id) }
  }
  const was = nameIn(base)
  const now = nameIn(current)
  const lane = (id: string | undefined, side: 'from' | 'to') => (id ? (side === 'from' ? was : now).lane(id) ?? (side === 'from' ? now : was).lane(id) ?? id : undefined)
  const roleWord = (id: string, side: 'from' | 'to' = 'to') => (side === 'from' ? was : now).role(id) ?? (side === 'from' ? now : was).role(id) ?? id
  const stepWord = (id: string, side: 'from' | 'to' = 'to') => (side === 'from' ? was : now).step(id) ?? (side === 'from' ? now : was).step(id) ?? id
  const list = (v: string | undefined, side: 'from' | 'to') => (v ? v.split(', ').map((r) => roleWord(r, side)).join(', ') : v)
  const shown = (field: string, v: string | undefined, side: 'from' | 'to') =>
    field === 'lane' ? lane(v, side) : field === 'roles' ? list(v, side) : field === 'source' || field === 'target' ? (v ? stepWord(v, side) : v) : v
  const change = (field: string, f: { from?: string; to?: string }) => ({ from: shown(field, f.from, 'from'), to: shown(field, f.to, 'to') })

  if (!base) {
    const n = (c: number, one: string, many = `${one}s`) => `${c} ${c === 1 ? one : many}`
    out.push({ key: 'version:created', kind: 'added', target: { kind: 'process' }, subject: current.name || current.id, what: `created with ${n(current.nodes.length, 'step')}, ${n(current.edges.length, 'link')} and ${n(current.roles.length, 'role')}` })
    return out
  }

  for (const f of diff.info) out.push({ key: `process:${f.field}`, kind: 'changed', target: { kind: 'process' }, subject: 'The process', what: `${word(f.field)} changed`, from: f.from, to: f.to })

  for (const s of diff.steps) {
    const subject = s.step.label || s.id
    const target: LineTarget = { kind: 'step', id: s.id }
    if (s.kind === 'added') out.push({ key: `step:${s.id}`, kind: 'added', target, subject, what: `${s.step.type} added${s.step.lane ? ` in ${lane(s.step.lane, 'to')}` : ''}` })
    else if (s.kind === 'removed') out.push({ key: `step:${s.id}`, kind: 'removed', target, subject, what: `${s.step.type} removed` })
    else {
      for (const f of s.fields) out.push({ key: `step:${s.id}:${f.field}`, kind: 'changed', target, subject, what: `${word(f.field)} changed`, ...change(f.field, f) })
      for (const c of s.raci) out.push({ key: `step:${s.id}:raci:${c.letter}:${c.role}`, kind: c.kind, target, subject, what: `${LETTER_WORD[c.letter]}: ${roleWord(c.role, c.kind === 'removed' ? 'from' : 'to')} ${c.kind}` })
      for (const c of s.items) {
        const what = c.list === 'attachments' ? `link or file “${c.text}” ${c.kind}` : c.list === 'handoffs' ? `hand-off to ${c.text} ${c.kind}` : c.list === 'subprocess' ? `process it stands for ${c.kind}: ${c.text}` : `${c.text} ${c.kind === 'added' ? '(added)' : '(removed)'}`
        out.push({ key: `step:${s.id}:${c.list}:${c.id}`, kind: c.kind, target, subject, what, from: c.list === 'access' ? undefined : c.from, to: c.list === 'access' ? undefined : c.to })
      }
      // something changed that has no line of its own (extra fields): still say so
      if (!s.fields.length && !s.raci.length && !s.items.length && !s.moved) out.push({ key: `step:${s.id}:other`, kind: 'changed', target, subject, what: 'other details changed' })
    }
  }

  const wasLinks = new Map((base.edges ?? []).map((e) => [e.id, e]))
  for (const l of diff.links) {
    // a link is known by the steps it joins and the label it had before this change
    const old = l.kind === 'changed' ? wasLinks.get(l.id) : l.link
    const side = l.kind === 'removed' ? 'from' : 'to'
    const subject = `${stepWord(l.link.source, side)} → ${stepWord(l.link.target, side)}${old?.label ? ` (${old.label})` : ''}`
    const target: LineTarget = { kind: 'link', id: l.id }
    if (l.kind !== 'changed') out.push({ key: `link:${l.id}`, kind: l.kind, target, subject, what: `link ${l.kind}` })
    else for (const f of l.fields) out.push({ key: `link:${l.id}:${f.field}`, kind: 'changed', target, subject, what: `${word(f.field)} changed`, ...change(f.field, f) })
  }

  const wasLanes = new Map((base.lanes ?? []).map((l) => [l.id, l]))
  for (const l of diff.lanes) {
    const target: LineTarget = { kind: 'lane', id: l.id }
    const subject = (l.kind === 'changed' ? wasLanes.get(l.id)?.name : undefined) ?? l.lane.name
    if (l.kind !== 'changed') out.push({ key: `lane:${l.id}`, kind: l.kind, target, subject, what: `lane ${l.kind}` })
    else for (const f of l.fields) out.push({ key: `lane:${l.id}:${f.field}`, kind: 'changed', target, subject, what: `${word(f.field)} changed`, ...change(f.field, f) })
  }

  const wasRoles = new Map(base.roles.map((r) => [r.id, r]))
  for (const r of diff.roles) {
    const target: LineTarget = { kind: 'role', id: r.id }
    const subject = (r.kind === 'changed' ? wasRoles.get(r.id)?.name : undefined) ?? r.role.name
    if (r.kind !== 'changed') out.push({ key: `role:${r.id}`, kind: r.kind, target, subject, what: `role ${r.kind}` })
    else for (const f of r.fields) out.push({ key: `role:${r.id}:${f.field}`, kind: 'changed', target, subject, what: `${word(f.field)} changed`, from: f.from, to: f.to })
  }
  return out
}

// ---- the log of a whole history ----

export interface LogEntry {
  /** The version number, or 'draft' for the work in progress */
  scope: NoteScope
  /** v3, or v4 · WIP */
  label: string
  /** When it was published (a draft has no date) */
  at?: string
  /** What the version was for, written when it was published */
  note?: string
  /** The version this one is compared with. Absent for the first version, and when an older version is no longer kept. */
  base?: VersionEntry
  /** True when the version before this one is not kept (the browser keeps only two) */
  earlierNotKept?: boolean
  /** True when the version exists on this branch only: it has not reached the main line yet */
  branchOnly?: boolean
  lines: ChangeLine[]
  summary: string
  notes: Notes
  /** Notes whose line is not part of this log any more (the change was undone afterwards, for instance) */
  orphans: [string, string][]
  /** Layout moves, which have no line of their own */
  moved: number
}

function entryFor(scope: NoteScope, label: string, base: VersionEntry | undefined, doc: ProcessFile, h: HistoryFile, extra: Partial<LogEntry> = {}): LogEntry {
  const diff = diffProcess(base?.doc, doc)
  const lines = changeLines(base?.doc, doc, diff)
  const notes = notesOf(h, scope)
  const keys = new Set(lines.map((l) => l.key))
  const summary = base ? summarizeDiff(diff) : lines[0] ? lines[0].what.replace(/^created with /, 'Created with ') : ''
  return { scope, label, base, lines, summary, notes, orphans: Object.entries(notes).filter(([k]) => !keys.has(k)), moved: diff.counts.moved, ...extra }
}

/** The change log, newest first: the work in progress (when there is any), then each published version. */
export function buildLog(h: HistoryFile, doc: ProcessFile, ctx: VersionContext = {}): LogEntry[] {
  const st = statusOf(h, doc, ctx)
  const trunkLatest = ctx.trunk ? latestVersion(ctx.trunk)?.n : undefined
  const out = h.versions.map((v, i) => {
    const e = entryFor(v.n, `v${v.n}`, h.versions[i - 1], v.doc, h, {
      at: v.at,
      note: v.note,
      ...(trunkLatest !== undefined && v.n > trunkLatest ? { branchOnly: true } : {}),
    })
    // the oldest version that is kept has nothing before it to compare with, though earlier ones existed (the browser keeps two):
    // do not pretend its whole content was added
    if (i === 0 && v.n > 1) Object.assign(e, { earlierNotKept: true, lines: [], summary: '', orphans: Object.entries(e.notes) })
    return e
  }).reverse()
  if (st.state === 'draft') out.unshift(entryFor('draft', st.label, previousVersion(h, doc, ctx), doc, h))
  return out
}

/** The diff between the open process and a chosen version, or the previous one when none is chosen. */
export function diffAgainst(h: HistoryFile, doc: ProcessFile, ctx: VersionContext = {}, baseN?: number): { base: VersionEntry | undefined; diff: ProcessDiff } {
  const base = baseN === undefined ? previousVersion(h, doc, ctx) : h.versions.find((v) => v.n === baseN) ?? ctx.trunk?.versions.find((v) => v.n === baseN)
  return { base, diff: diffProcess(base?.doc, doc) }
}

// ---- notes, for an export ----

/** A note from the change log, ready to be put where it belongs in an export: a comment on a Visio shape, for instance. */
export interface ExportNote {
  /** What it is about: a step, a link or a lane that is in the process now, or the page as a whole */
  target: { kind: 'step' | 'link' | 'lane' | 'page'; id?: string }
  /** v3, or v4 · WIP */
  version: string
  /** When the version was published (ISO 8601). Work in progress has no date. */
  at?: string
  /** What the line is about: "Check invoice", "Check invoice → Approve", "The process". A version's own note has none. */
  subject?: string
  /** What happened to it: "label changed (Check → Check invoice)". A version's own note says it was published. */
  about: string
  text: string
}

/**
 * Every note of the history, oldest version first and the work in progress last, each with the place it belongs.
 * A note on something that is not in the process any more (a step that was removed) goes on the page, with what it was about.
 * Notes on a change that is no longer in the log are not returned, only counted.
 */
export function exportNotes(h: HistoryFile, doc: ProcessFile, ctx: VersionContext = {}): { notes: ExportNote[]; dropped: number } {
  const there = {
    step: new Set(doc.nodes.map((n) => n.id)),
    link: new Set(doc.edges.map((e) => e.id)),
    lane: new Set((doc.lanes ?? []).map((l) => l.id)),
  }
  const notes: ExportNote[] = []
  let dropped = 0
  for (const e of buildLog(h, doc, ctx).reverse()) {
    const at = e.at ? { at: e.at } : {}
    if (typeof e.scope === 'number' && e.note?.trim()) notes.push({ target: { kind: 'page' }, version: e.label, ...at, about: 'published', text: e.note.trim() })
    for (const l of e.lines) {
      const text = e.notes[l.key]?.trim()
      if (!text) continue
      const k = l.target.kind
      const id = l.target.id
      const onShape = (k === 'step' || k === 'link' || k === 'lane') && id !== undefined && there[k].has(id)
      notes.push({ target: onShape ? { kind: k, id } : { kind: 'page' }, version: e.label, ...at, subject: l.subject, about: lineDetail(l), text })
    }
    dropped += e.orphans.filter(([, text]) => text.trim()).length
  }
  return { notes, dropped }
}
