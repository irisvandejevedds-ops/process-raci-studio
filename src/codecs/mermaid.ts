// Mermaid flowcharts: readable on GitHub and in Obsidian. Holds the map (steps, links, lanes as subgraphs) but not the RACI.
import { ID_PATTERN, slug, tidy, uniqueId } from '../model'
import type { Lane, Link, ProcessFile, Step } from '../types'
import type { ExportResult, ImportResult } from './csv'

const RESERVED = new Set(['end', 'graph', 'flowchart', 'subgraph', 'style', 'class', 'classdef', 'click', 'default', 'direction', 'linkstyle', 'call', 'href', 'interpolate'])

/** Ids Mermaid accepts for a list of step ids. The same list always gives the same result. */
export function mermaidIds(ids: string[]): Map<string, string> {
  const out = new Map<string, string>()
  const used = new Set<string>()
  for (const id of ids) {
    let m = id.replace(/[^A-Za-z0-9_]/g, '_')
    if (!/^[A-Za-z_]/.test(m)) m = `n${m}`
    if (RESERVED.has(m.toLowerCase())) m += '_'
    let u = m
    for (let n = 2; used.has(u); n++) u = `${m}_${n}`
    used.add(u)
    out.set(id, u)
  }
  return out
}

export interface MermaidOptions { direction?: 'LR' | 'TB' }

const quote = (t: string) => `"${t.replace(/"/g, '#quot;').replace(/\r?\n/g, '<br/>')}"`

export function toMermaid(file: ProcessFile, opts: MermaidOptions = {}): ExportResult {
  const ids = mermaidIds(file.nodes.map((n) => n.id))
  const taken = new Set(ids.values())
  const shape = (s: Step) => {
    const t = quote(s.label || s.id)
    return s.type === 'start' ? `([${t}])` : s.type === 'end' ? `(((${t})))` : s.type === 'decision' ? `{${t}}` : `[${t}]`
  }
  const node = (s: Step, pad: string) => `${pad}${ids.get(s.id)}${shape(s)}`
  const lines = [`flowchart ${opts.direction ?? 'LR'}`]
  const laneIds = new Map<string, string>()
  for (const l of file.lanes ?? []) {
    let id = `lane_${l.id.replace(/[^A-Za-z0-9_]/g, '_')}`
    while (taken.has(id)) id += '_'
    taken.add(id)
    laneIds.set(l.id, id)
  }
  for (const l of file.lanes ?? []) {
    const inside = file.nodes.filter((n) => n.lane === l.id)
    if (!inside.length) continue
    lines.push(`  subgraph ${laneIds.get(l.id)}[${quote(l.name)}]`, ...inside.map((n) => node(n, '    ')), '  end')
  }
  for (const n of file.nodes.filter((n) => !n.lane || !laneIds.has(n.lane))) lines.push(node(n, '  '))
  for (const e of file.edges) {
    const text = e.label ?? e.condition
    lines.push(`  ${ids.get(e.source)} -->${text ? `|${quote(text)}|` : ''} ${ids.get(e.target)}`)
  }
  return { text: lines.join('\n') + '\n', warnings: ['Mermaid keeps the steps, links and lanes. It has no place for roles, RACI letters, details or the layout.'] }
}

// ---- reading ----

type Shape = 'rect' | 'round' | 'stadium' | 'circle' | 'double' | 'diamond' | 'hex' | 'other'

export interface MermaidGraph {
  nodes: { id: string; label: string; shape: Shape; lane?: string; labelled: boolean }[]
  edges: { source: string; target: string; label?: string }[]
  lanes: { id: string; name: string }[]
  skipped: string[]
}

const SHAPES: [string, string[], Shape][] = [
  ['(((', [')))'], 'double'],
  ['((', ['))'], 'circle'],
  ['([', ['])'], 'stadium'],
  ['[[', [']]'], 'rect'],
  ['[(', [')]'], 'rect'],
  ['[/', ['/]', '\\]'], 'rect'],
  ['[\\', ['\\]', '/]'], 'rect'],
  ['{{', ['}}'], 'hex'],
  ['{', ['}'], 'diamond'],
  ['(', [')'], 'round'],
  ['[', [']'], 'rect'],
]

function clean(t: string): string {
  return t
    .replace(/^"([\s\S]*)"$/, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/#quot;/g, '"')
    .replace(/#amp;/g, '&')
    .replace(/#lt;/g, '<')
    .replace(/#gt;/g, '>')
    .replace(/^`([\s\S]*)`$/, '$1')
    .trim()
}

/** Splits a line at ";" except inside quotes and brackets. */
function statements(line: string): string[] {
  const out: string[] = []
  let depth = 0
  let quoted = false
  let cur = ''
  for (const c of line) {
    if (c === '"') quoted = !quoted
    else if (!quoted && '([{'.includes(c)) depth++
    else if (!quoted && ')]}'.includes(c)) depth = Math.max(0, depth - 1)
    if (c === ';' && !quoted && depth === 0) (out.push(cur), (cur = ''))
    else cur += c
  }
  out.push(cur)
  return out.map((s) => s.trim()).filter(Boolean)
}

class Skip extends Error {}

export function parseMermaid(source: string): MermaidGraph {
  let text = source.replace(/\r\n?/g, '\n').replace(/^\s*---\n[\s\S]*?\n---\n/, '').replace(/%%\{[\s\S]*?\}%%/g, '')
  const lines: string[] = []
  for (const raw of text.split('\n')) {
    const t = raw.trim()
    if (t && !t.startsWith('%%')) lines.push(...statements(t))
  }
  text = ''
  const head = lines.shift() ?? ''
  if (!/^(flowchart|graph)(\s|$)/i.test(head)) {
    throw new Error(/^[A-Za-z]+Diagram|^(gantt|pie|journey|mindmap|timeline)\b/i.test(head)
      ? `This is a different kind of Mermaid diagram. Only flowcharts are supported (start with "flowchart LR").`
      : `This does not look like a Mermaid flowchart. It should start with "flowchart LR" or "graph TD".`)
  }
  const g: MermaidGraph = { nodes: [], edges: [], lanes: [], skipped: [] }
  const byId = new Map<string, MermaidGraph['nodes'][number]>()
  const stack: string[] = []
  const laneCount = { n: 0 }

  const ensure = (id: string) => {
    let n = byId.get(id)
    if (!n) {
      n = { id, label: id, shape: 'rect', labelled: false }
      byId.set(id, n)
      g.nodes.push(n)
    }
    if (!n.lane && stack.length) n.lane = stack[stack.length - 1]
    return n
  }

  for (const st of lines) {
    if (/^end$/i.test(st)) {
      stack.pop()
      continue
    }
    const sub = /^subgraph\b\s*(.*)$/i.exec(st)
    if (sub) {
      const rest = sub[1].trim()
      let title = rest
      let id = ''
      const m = /^([^\s[\]"]+)\s*\[\s*([\s\S]*?)\s*\]$/.exec(rest)
      if (m) (id = m[1], (title = clean(m[2])))
      else title = clean(rest)
      title = title || `Lane ${laneCount.n + 1}`
      laneCount.n++
      const wanted = id.replace(/^lane_/, '')
      const lane = uniqueId(g.lanes.map((l) => l.id), ID_PATTERN.test(wanted) && !/^lane\d*$/i.test(wanted) ? wanted : slug(title || id, 'lane'))
      g.lanes.push({ id: lane, name: title })
      stack.push(lane)
      continue
    }
    if (/^(direction|style|classDef|class|click|linkStyle|accTitle|accDescr|title|callback)\b/i.test(st)) continue
    try {
      chain(st)
    } catch (e) {
      if (!(e instanceof Skip)) throw e
      g.skipped.push(st)
    }
  }

  function chain(st: string) {
    let i = 0
    const ws = () => {
      while (i < st.length && /\s/.test(st[i])) i++
    }
    const node = () => {
      ws()
      const m = /^[A-Za-z0-9_\u00C0-\uFFFF](?:[\w\u00C0-\uFFFF]|-(?=[\w\u00C0-\uFFFF]))*/.exec(st.slice(i))
      if (!m) throw new Skip()
      i += m[0].length
      const id = m[0]
      const at = i
      ws()
      let shape: Shape | undefined
      let label: string | undefined
      const rest = st.slice(i)
      const open = SHAPES.find(([o]) => rest.startsWith(o))
      if (open) {
        const [o, closers, kind] = open
        let j = o.length
        let value: string
        if (rest[j] === '"') {
          const end = rest.indexOf('"', j + 1)
          if (end < 0) throw new Skip()
          value = rest.slice(j, end + 1)
          j = end + 1
          while (rest[j] === ' ') j++
          if (!closers.some((c) => rest.startsWith(c, j))) throw new Skip()
          j += closers.find((c) => rest.startsWith(c, j))!.length
        } else {
          const ends = closers.map((c) => ({ c, k: rest.indexOf(c, j) })).filter((x) => x.k >= 0).sort((a, b) => a.k - b.k)
          if (!ends.length) throw new Skip()
          value = rest.slice(j, ends[0].k)
          j = ends[0].k + ends[0].c.length
        }
        i += j
        shape = kind
        label = clean(value)
      } else if (at === i && st[i] === '>' && !st.startsWith('>', i + 1) && st.indexOf(']', i) > 0 && !/^>\s/.test(rest)) {
        const end = st.indexOf(']', i)
        label = clean(st.slice(i + 1, end))
        i = end + 1
        shape = 'other'
      } else i = at
      const cls = /^:::[\w-]+/.exec(st.slice(i))
      if (cls) i += cls[0].length
      const n = ensure(id)
      if (shape) Object.assign(n, { shape, label: label || id, labelled: true })
      return id
    }
    const group = () => {
      const ids = [node()]
      ws()
      while (st[i] === '&') {
        i++
        ids.push(node())
        ws()
      }
      return ids
    }
    const op = (): { label?: string; both: boolean; hidden: boolean } => {
      ws()
      const rest = st.slice(i)
      let m: RegExpExecArray | null
      let label: string | undefined
      let both = false
      let hidden = false
      if ((m = /^(<?)--\s+(.+?)\s+(?:-->|---|--[xo]|<--)/.exec(rest)) || (m = /^(<?)==\s+(.+?)\s+(?:==>|===)/.exec(rest)) || (m = /^(<?)-\.\s+(.+?)\s+\.->?/.exec(rest)) || (m = /^(<?)--([^-<>=|\s][^-<>=|]*?)(?:-->|---)/.exec(rest))) {
        label = clean(m[2])
        both = m[1] === '<'
      } else if ((m = /^(<?)(-{2,}|={2,})[>xo]?/.exec(rest)) || (m = /^(<?)-\.+->?/.exec(rest))) {
        both = m[1] === '<' && /[>]$/.test(m[0])
      } else if ((m = /^~{3,}/.exec(rest))) hidden = true
      else throw new Skip()
      i += m[0].length
      const lab = /^\s*\|([^|]*)\|/.exec(st.slice(i))
      if (lab) {
        label = clean(lab[1])
        i += lab[0].length
      }
      return { label: label || undefined, both, hidden }
    }
    let left = group()
    ws()
    while (i < st.length) {
      const o = op()
      const right = group()
      if (!o.hidden) {
        for (const a of left) for (const b of right) {
          g.edges.push({ source: a, target: b, label: o.label })
          if (o.both) g.edges.push({ source: b, target: a, label: o.label })
        }
      }
      left = right
      ws()
    }
  }

  const used = new Set(g.nodes.map((n) => n.lane))
  g.lanes = g.lanes.filter((l) => used.has(l.id))
  return g
}

/** Turns a parsed flowchart into a process. `names` maps Mermaid ids back to step ids when they are known. */
export function graphToProcess(g: MermaidGraph, opts: { name: string; names?: Map<string, string> }): ProcessFile {
  const incoming = new Map<string, number>()
  const outgoing = new Map<string, number>()
  for (const e of g.edges) {
    outgoing.set(e.source, (outgoing.get(e.source) ?? 0) + 1)
    incoming.set(e.target, (incoming.get(e.target) ?? 0) + 1)
  }
  const ids = new Map<string, string>()
  const taken: string[] = []
  for (const n of g.nodes) {
    const wanted = opts.names?.get(n.id) ?? (ID_PATTERN.test(n.id) ? n.id : slug(n.id, 'step'))
    const id = uniqueId(taken, wanted)
    taken.push(id)
    ids.set(n.id, id)
  }
  const kind = (n: MermaidGraph['nodes'][number]): string => {
    if (n.shape === 'diamond' || n.shape === 'hex') return 'decision'
    if (n.shape === 'double') return 'end'
    if (n.shape === 'stadium' || n.shape === 'circle') return !incoming.get(n.id) ? 'start' : !outgoing.get(n.id) ? 'end' : 'task'
    return 'task'
  }
  const nodes: Step[] = g.nodes.map((n) => ({ id: ids.get(n.id)!, type: kind(n), label: n.labelled ? n.label : n.label, ...(n.lane ? { lane: n.lane } : {}) }))
  const lanes: Lane[] = g.lanes.map((l) => ({ id: l.id, name: l.name }))
  const edges: Link[] = g.edges.map((e, i) => ({ id: `e${i + 1}`, source: ids.get(e.source)!, target: ids.get(e.target)!, ...(e.label ? { label: e.label } : {}) }))
  return { schemaVersion: 1, id: slug(opts.name, 'process'), name: opts.name, roles: [], ...(lanes.length ? { lanes } : {}), nodes, edges }
}

export function fromMermaid(text: string, name = 'Imported flowchart'): ImportResult {
  const g = parseMermaid(text)
  if (!g.nodes.length) throw new Error('The flowchart has no steps.')
  const warnings = ['Mermaid has no roles or RACI letters. Add roles in the matrix after opening it.']
  if (g.skipped.length) warnings.push(`Skipped ${g.skipped.length} line${g.skipped.length === 1 ? '' : 's'} that are not steps or links: ${g.skipped.slice(0, 3).join(' | ')}${g.skipped.length > 3 ? ' …' : ''}`)
  return { file: tidy(graphToProcess(g, { name })), warnings }
}
