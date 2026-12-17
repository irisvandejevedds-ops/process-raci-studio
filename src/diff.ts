// What differs between two states of a process, in words.
import type { ProcessFile, Step } from './types'

export interface Change { group: 'Steps' | 'Lines' | 'Roles and lanes' | 'Legend' | 'Layout' | 'Process'; text: string }

const json = (v: unknown) => JSON.stringify(v ?? null)
const nameOf = (s: Step) => `${s.metadata?.ref ? `${s.metadata.ref} ` : ''}${s.label.replace(/\s+/g, ' ').trim() || 'Unnamed step'}`
const list = (parts: string[]) => parts.join(', ')

/** The changes that turn `from` into `to`. */
export function changes(from: ProcessFile, to: ProcessFile): Change[] {
  const out: Change[] = []
  const add = (group: Change['group'], text: string) => out.push({ group, text })
  if (from.name !== to.name) add('Process', `Renamed from “${from.name ?? ''}” to “${to.name ?? ''}”`)
  if (from.description !== to.description) add('Process', 'Description edited')

  const before = new Map(from.nodes.map((n) => [n.id, n]))
  const after = new Map(to.nodes.map((n) => [n.id, n]))
  let moved = 0
  for (const n of to.nodes) {
    const o = before.get(n.id)
    if (!o) {
      add('Steps', `Added ${nameOf(n)}`)
      continue
    }
    const what: string[] = []
    if (o.label !== n.label) what.push(`renamed from “${o.label.replace(/\s+/g, ' ').trim()}”`)
    if (o.type !== n.type) what.push(`type ${o.type} → ${n.type}`)
    if (json(o.raci) !== json(n.raci)) what.push('RACI')
    if (json(o.record) !== json(n.record)) what.push('record owners')
    if (o.description !== n.description || o.notes !== n.notes || o.sla !== n.sla) what.push('text')
    if (json(o.metadata?.look) !== json(n.metadata?.look)) what.push('style')
    if (o.lane !== n.lane) what.push('lane')
    if (o.metadata?.group !== n.metadata?.group) what.push('group')
    if (what.length) add('Steps', `Changed ${nameOf(n)}: ${list(what)}`)
    else if (json(o.position) !== json(n.position)) moved++
    if (what.length && json(o.position) !== json(n.position)) moved++
  }
  for (const n of from.nodes) if (!after.has(n.id)) add('Steps', `Removed ${nameOf(n)}`)

  const call = (f: ProcessFile, id: string) => {
    const s = f.nodes.find((n) => n.id === id)
    return s ? nameOf(s) : id
  }
  const lines = new Map(from.edges.map((e) => [e.id, e]))
  let redrawn = 0
  for (const e of to.edges) {
    const o = lines.get(e.id)
    const line = `${call(to, e.source)} → ${call(to, e.target)}`
    if (!o) add('Lines', `Added ${line}`)
    else if (o.source !== e.source || o.target !== e.target) add('Lines', `Moved an end: now ${line}, was ${call(from, o.source)} → ${call(from, o.target)}`)
    else if (o.label !== e.label || o.condition !== e.condition) add('Lines', `Relabelled ${line}: “${o.label ?? o.condition ?? ''}” → “${e.label ?? e.condition ?? ''}”`)
    else if (json(o.metadata?.via) !== json(e.metadata?.via)) redrawn++
  }
  const kept = new Set(to.edges.map((e) => e.id))
  for (const e of from.edges) if (!kept.has(e.id)) add('Lines', `Removed ${call(from, e.source)} → ${call(from, e.target)}`)

  const named = (group: Change['group'], what: string, a: { id?: string; name?: string; label?: string }[], b: typeof a) => {
    const key = (x: (typeof a)[number]) => x.id ?? x.label ?? ''
    const title = (x: (typeof a)[number]) => x.name ?? x.label ?? x.id ?? ''
    const old = new Map(a.map((x) => [key(x), x]))
    const now = new Set(b.map(key))
    for (const x of b) {
      const o = old.get(key(x))
      if (!o) add(group, `Added ${what} ${title(x)}`)
      else if (json(o) !== json(x)) add(group, `Changed ${what} ${title(x)}`)
    }
    for (const x of a) if (!now.has(key(x))) add(group, `Removed ${what} ${title(x)}`)
  }
  named('Roles and lanes', 'role', from.roles, to.roles)
  named('Roles and lanes', 'lane', from.lanes ?? [], to.lanes ?? [])
  // entries gain an id the first time they are restyled, so they are matched by their label
  const bare = (f: ProcessFile) => (f.legend ?? []).map(({ id: _id, ...l }) => l)
  named('Legend', 'entry', bare(from), bare(to))

  if (moved) add('Layout', `${moved} step${moved === 1 ? '' : 's'} moved`)
  if (redrawn) add('Layout', `${redrawn} line${redrawn === 1 ? '' : 's'} reshaped`)
  return out
}
