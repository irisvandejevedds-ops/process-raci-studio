// Literate Markdown: front matter, a Mermaid diagram, a RACI table and a step table in one note.
// Reads well on GitHub and in Obsidian, and can be edited by hand and imported again.
import { ID_PATTERN, checkProcess, flowOrder, slug, tidy, uniqueId } from '../model'
import { LETTERS, hasRaci, type Lane, type Link, type ProcessFile, type Role, type Step } from '../types'
import { lettersText, readTable, splitHeading, type ExportResult, type ImportResult } from './csv'
import { graphToProcess, mermaidIds, parseMermaid, toMermaid } from './mermaid'

export interface MarkdownOptions {
  /** keep positions, link ids and custom fields in a comment that renders as nothing */
  extras?: boolean
}

const cell = (s: string | undefined) => (s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')
const row = (cells: (string | undefined)[]) => `| ${cells.map(cell).join(' | ')} |`
const unescape = (s: string) => s.replace(/<br\s*\/?>/gi, '\n').replace(/\\\|/g, '|').trim()

function table(head: string[], rows: (string | undefined)[][], center: number[] = []): string[] {
  return [row(head), `| ${head.map((_, i) => (center.includes(i) ? ':---:' : '---')).join(' | ')} |`, ...rows.map(row)]
}

export function toMarkdown(file: ProcessFile, opts: MarkdownOptions = {}): ExportResult {
  const out: string[] = ['---', 'schemaVersion: 1', `id: ${file.id}`]
  if (file.name) out.push(`name: ${JSON.stringify(file.name)}`)
  if (file.description) out.push(`description: ${JSON.stringify(file.description)}`)
  out.push(`roles: ${JSON.stringify(file.roles)}`)
  if (file.lanes?.length) out.push(`lanes: ${JSON.stringify(file.lanes)}`)
  out.push('---', '', `# ${file.name ?? file.id}`, '')
  if (file.description) out.push(file.description, '')
  out.push('## Process map', '', '```mermaid', toMermaid(file).text.trimEnd(), '```', '')

  const names = file.roles.map((r) => r.name)
  const heading = (r: Role) => (names.filter((n) => n === r.name).length > 1 ? `${r.name} [${r.id}]` : r.name)
  const steps = flowOrder(file).filter(hasRaci)
  out.push('## RACI', '')
  if (steps.length && file.roles.length) {
    out.push(...table(['Step', 'ID', ...file.roles.map(heading)], steps.map((s) => [s.label, `\`${s.id}\``, ...file.roles.map((r) => lettersText(LETTERS.filter((l) => s.raci?.[l]?.includes(r.id))))]), file.roles.map((_, i) => i + 2)))
    out.push('', '**R** Responsible · **A** Accountable · **C** Consulted · **I** Informed')
  } else out.push('_No roles or assignments yet._')
  out.push('', '## Step details', '')
  const laneName = (s: Step) => file.lanes?.find((l) => l.id === s.lane)?.name
  out.push(...table(['ID', 'Step', 'Type', 'Lane', 'Description', 'SLA', 'Notes'], file.nodes.map((s) => [`\`${s.id}\``, s.label, s.type, laneName(s), s.description, s.sla, s.notes])))
  out.push('')
  if (opts.extras !== false) {
    const extras = {
      positions: Object.fromEntries(file.nodes.filter((n) => n.position).map((n) => [n.id, [n.position!.x, n.position!.y]])),
      edges: file.edges,
      stepMetadata: Object.fromEntries(file.nodes.filter((n) => n.metadata).map((n) => [n.id, n.metadata])),
      metadata: file.metadata,
    }
    out.push(`<!-- raci-studio:extras ${JSON.stringify(extras).replace(/--/g, '-\\u002d')} -->`, '')
  }
  return { text: out.join('\n'), warnings: opts.extras === false ? ['Positions and custom fields are not kept without the hidden extras comment.'] : [] }
}

// ---- reading ----

function splitFront(text: string): { front: string; body: string } {
  const m = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)
  return m ? { front: m[1], body: text.slice(m[0].length) } : { front: '', body: text }
}

function frontValues(front: string): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const line of front.split(/\r?\n/)) {
    const m = /^([A-Za-z_$][\w$-]*)\s*:\s*(.*)$/.exec(line)
    if (!m) continue
    const v = m[2].trim()
    if (/^[[{"]/.test(v)) {
      try {
        out[m[1]] = JSON.parse(v)
        continue
      } catch {
        /* fall through and keep the text */
      }
    }
    out[m[1]] = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : /^'.*'$/.test(v) ? v.slice(1, -1).replace(/''/g, "'") : v
  }
  return out
}

function splitRow(line: string): string[] {
  const cells: string[] = []
  let cur = ''
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && line[i + 1] === '|') (cur += '\\|', i++)
    else if (line[i] === '|') (cells.push(cur), (cur = ''))
    else cur += line[i]
  }
  cells.push(cur)
  if (cells[0].trim() === '') cells.shift()
  if (cells.length && cells[cells.length - 1].trim() === '') cells.pop()
  return cells.map(unescape)
}

/** Every table outside code fences, as a grid with the heading row first. */
export function markdownTables(body: string): string[][][] {
  const lines = body.split(/\r?\n/)
  const out: string[][][] = []
  let fence = false
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence
    if (fence || !lines[i].includes('|') || !lines[i + 1] || !/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) continue
    const grid = [splitRow(lines[i])]
    let j = i + 2
    while (j < lines.length && lines[j].includes('|') && lines[j].trim()) grid.push(splitRow(lines[j++]))
    out.push(grid)
    i = j - 1
  }
  return out
}

const bare = (s: string) => s.replace(/^`+|`+$/g, '').trim()
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

export function fromMarkdown(text: string, nameHint = 'Imported note'): ImportResult {
  const { front, body } = splitFront(text)
  const fm = frontValues(front)
  const warnings: string[] = []
  let extras: { positions?: Record<string, [number, number]>; edges?: Link[]; stepMetadata?: Record<string, Record<string, unknown>>; metadata?: Record<string, unknown> } = {}
  const ex = /<!--\s*raci-studio:extras\s+([\s\S]*?)\s*-->/.exec(body)
  if (ex) {
    try {
      extras = JSON.parse(ex[1])
    } catch {
      warnings.push('The hidden layout comment could not be read, so the layout was rebuilt.')
    }
  }
  const mer = /(?:```|~~~)\s*mermaid[^\n]*\n([\s\S]*?)\n\s*(?:```|~~~)/i.exec(body)
  const tables = markdownTables(body)
  const stepTable = tables.find((t) => t[0].map(norm).includes('id') && t[0].map(norm).includes('type'))
  const raciGrid = tables.find((t) => t !== stepTable && t[0].map(norm).some((h) => h === 'step' || h === 'task' || h === 'activity') && t[0].length > 1)
  if (!mer && !stepTable && !raciGrid) throw new Error('Nothing to import. Expected a ```mermaid diagram and a table of steps, or the front matter this app writes.')

  const heading = /^#\s+(.+)$/m.exec(body)?.[1].trim()
  const name = typeof fm.name === 'string' ? fm.name : heading ?? nameHint
  const id = typeof fm.id === 'string' && ID_PATTERN.test(fm.id) ? fm.id : slug(name, 'process')

  // roles: from the front matter, then any extra RACI column
  const roles: Role[] = Array.isArray(fm.roles) ? (fm.roles as Role[]).filter((r) => r && typeof r.id === 'string' && typeof r.name === 'string') : []
  const raci = raciGrid ? readTable(raciGrid.map((r) => r.map(bare))) : undefined
  if (raci) warnings.push(...raci.warnings)
  const colRole: string[] = []
  for (const c of raci?.roleCols ?? []) {
    let r = roles.find((x) => (c.id && x.id === c.id) || x.name.toLowerCase() === c.name.toLowerCase())
    if (!r) {
      r = { id: uniqueId(roles.map((x) => x.id), c.id ?? slug(c.name, 'role')), name: c.name }
      roles.push(r)
    }
    colRole.push(r.id)
  }

  // steps: the diagram gives labels, links and lanes; the step table gives the rest
  const detail = new Map<string, Record<string, string>>()
  const tableIds: string[] = []
  if (stepTable) {
    const head = stepTable[0].map(norm)
    for (const r of stepTable.slice(1)) {
      const get = (k: string) => (r[head.indexOf(k)] ?? '').trim()
      const sid = bare(get('id'))
      if (!sid) continue
      tableIds.push(sid)
      detail.set(sid, { label: get('step'), type: get('type'), lane: get('lane'), description: get('description'), sla: get('sla'), notes: get('notes') })
    }
  }
  const back = new Map([...mermaidIds(tableIds)].map(([orig, m]) => [m, orig]))

  let file: ProcessFile
  const lanes: Lane[] = Array.isArray(fm.lanes) ? (fm.lanes as Lane[]).filter((l) => l && typeof l.id === 'string' && typeof l.name === 'string') : []
  const laneFor = (v: string | undefined) => (v ? lanes.find((l) => l.id === v || l.name.toLowerCase() === v.toLowerCase()) : undefined)
  if (mer) {
    const g = parseMermaid(mer[1])
    const base = graphToProcess(g, { name, names: back })
    // subgraphs become the front matter's lanes where the names match, else new lanes
    const laneOf = new Map<string, string>()
    for (const gl of g.lanes) {
      const known = lanes.find((l) => l.name.toLowerCase() === gl.name.toLowerCase())
      if (known) laneOf.set(gl.id, known.id)
      else {
        const created = { id: uniqueId(lanes.map((l) => l.id), slug(gl.name, 'lane')), name: gl.name }
        lanes.push(created)
        laneOf.set(gl.id, created.id)
      }
    }
    file = { ...base, id, name, roles, nodes: base.nodes.map((n) => (n.lane ? { ...n, lane: laneOf.get(n.lane) ?? n.lane } : n)) }
    if (lanes.length) file.lanes = lanes
    else delete file.lanes
  } else {
    file = { schemaVersion: 1, id, name, roles, ...(lanes.length ? { lanes } : {}), nodes: [], edges: [] }
  }

  // merge the step table
  const known = new Set(file.nodes.map((n) => n.id))
  const nodes: Step[] = file.nodes.map((n) => {
    const d = detail.get(n.id)
    if (!d) return n
    const type = ['start', 'task', 'decision', 'end'].includes(d.type) || /^x-/.test(d.type) ? d.type : n.type
    const lane = n.lane ?? laneFor(d.lane)?.id
    return { ...n, type, ...(lane ? { lane } : {}), ...(d.description ? { description: d.description } : {}), ...(d.sla ? { sla: d.sla } : {}), ...(d.notes ? { notes: d.notes } : {}) }
  })
  for (const sid of tableIds) {
    if (known.has(sid) || !ID_PATTERN.test(sid)) continue
    const d = detail.get(sid)!
    const lane = laneFor(d.lane)?.id
    nodes.push({ id: sid, type: ['start', 'task', 'decision', 'end'].includes(d.type) ? d.type : 'task', label: d.label || sid, ...(lane ? { lane } : {}), ...(d.description ? { description: d.description } : {}), ...(d.sla ? { sla: d.sla } : {}), ...(d.notes ? { notes: d.notes } : {}) })
    known.add(sid)
    warnings.push(`"${d.label || sid}" is in the step table but not in the diagram, so it has no links.`)
  }
  // keep the order of the step table, so a round trip gives the same file
  const rank = new Map(tableIds.map((t, i) => [t, i]))
  nodes.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9))
  file = { ...file, nodes }

  // merge the RACI table
  if (raci) {
    for (const r of raci.rows) {
      const step = file.nodes.find((n) => (r.id && n.id === bare(r.id)) || (!r.id && n.label.toLowerCase() === r.label.toLowerCase())) ?? file.nodes.find((n) => n.label.toLowerCase() === r.label.toLowerCase())
      if (!step) {
        warnings.push(`RACI row "${r.label}" matches no step in the diagram.`)
        continue
      }
      const map: Step['raci'] = {}
      r.letters.forEach((ls, i) => ls.forEach((l) => (map[l] = [...(map[l] ?? []), colRole[i]])))
      step.raci = Object.keys(map).length ? map : undefined
    }
  }

  // extras: positions, link ids, custom fields
  const positioned = extras.positions ? file.nodes.filter((n) => extras.positions![n.id]).length : 0
  file = {
    ...file,
    nodes: file.nodes.map((n) => ({
      ...n,
      ...(extras.positions?.[n.id] ? { position: { x: extras.positions[n.id][0], y: extras.positions[n.id][1] } } : {}),
      ...(extras.stepMetadata?.[n.id] ? { metadata: extras.stepMetadata[n.id] } : {}),
    })),
    edges: file.edges.map((e) => {
      const old = extras.edges?.find((x) => x.source === e.source && x.target === e.target)
      return old ? { ...e, id: old.id, ...(old.condition ? { condition: old.condition } : {}), ...(old.metadata ? { metadata: old.metadata } : {}) } : e
    }),
    ...(extras.metadata ? { metadata: extras.metadata } : {}),
  }
  const ids = new Set<string>()
  file.edges = file.edges.map((e, i) => {
    let eid = e.id
    if (ids.has(eid)) eid = `e${file.edges.length + i + 1}`
    ids.add(eid)
    return { ...e, id: eid }
  })
  if (typeof fm.description === 'string') file.description = fm.description
  if (!positioned) file = tidy(file)
  return { file: checkProcess(file), warnings }
}
