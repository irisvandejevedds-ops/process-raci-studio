// RACI tables as CSV: what Excel, Sheets and most task tools read and write.
import { ID_PATTERN, addRole, slug, tidy, uniqueId, flowOrder } from '../model'
import { LETTERS, hasRaci, type Letter, type Lane, type Link, type ProcessFile, type Role, type Step } from '../types'

export interface ExportResult { text: string; warnings: string[] }
export interface ImportResult { file: ProcessFile; warnings: string[] }

// ---- plain CSV ----

function detectDelimiter(s: string): string {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0, '|': 0 }
  let q = false
  for (const c of s) {
    if (c === '"') q = !q
    else if (!q && (c === '\n' || c === '\r')) break
    else if (!q && c in counts) counts[c]++
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]
  return best[1] > 0 ? best[0] : ','
}

/** Parses CSV or TSV text (comma, semicolon, tab or pipe separated). Blank rows are dropped. */
export function parseCsv(text: string, delimiter?: string): string[][] {
  const s = text.replace(/^\uFEFF/, '')
  const d = delimiter ?? detectDelimiter(s)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const endField = () => (row.push(field), (field = ''))
  const endRow = () => (endField(), rows.push(row), (row = []))
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') (field += '"', i++)
        else quoted = false
      } else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === d) endField()
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      endRow()
    } else field += c
  }
  if (field !== '' || row.length) endRow()
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

export function csvText(rows: string[][], delimiter = ','): string {
  const cell = (v: string) => (/["\r\n]/.test(v) || v.includes(delimiter) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  return rows.map((r) => r.map(cell).join(delimiter)).join('\r\n') + '\r\n'
}

// ---- RACI letters in a cell ----

const WORDS: Record<string, Letter> = { responsible: 'R', accountable: 'A', consulted: 'C', informed: 'I', resp: 'R', acct: 'A', consult: 'C', inform: 'I' }

/** "A/R", "R, C", "AR", "Responsible" -> letters. Empty -> []. Anything else -> null. */
export function parseLetters(cell: string): Letter[] | null {
  const t = cell.trim()
  if (!t) return []
  const out = new Set<Letter>()
  for (const tok of t.split(/[\s,/&+;|-]+/).filter(Boolean)) {
    const word = WORDS[tok.toLowerCase()]
    if (word) out.add(word)
    else if (/^[RACI]{1,4}$/i.test(tok)) for (const ch of tok.toUpperCase()) out.add(ch as Letter)
    else return null
  }
  return [...out]
}

export const lettersText = (l: Letter[]) => LETTERS.filter((x) => l.includes(x)).join('/')

// ---- export ----

export interface RaciCsvOptions {
  delimiter?: string
  /** add each role's id to its heading, so a re-import finds the same roles */
  roleIds?: boolean
  /** include start, decision and end steps (with a Type column) */
  allSteps?: boolean
  lane?: boolean
  details?: boolean
}

function roleHeadings(roles: Role[], withIds: boolean): string[] {
  const names = roles.map((r) => r.name)
  return roles.map((r) => (withIds || names.filter((n) => n === r.name).length > 1 ? `${r.name} [${r.id}]` : r.name))
}

export function toRaciCsv(file: ProcessFile, opts: RaciCsvOptions = {}): ExportResult {
  const { lane = true, details = true } = opts
  const steps = flowOrder(file).filter((s) => opts.allSteps || hasRaci(s))
  const laneName = (s: Step) => file.lanes?.find((l) => l.id === s.lane)?.name ?? ''
  const head = ['Step ID', 'Step', ...(opts.allSteps ? ['Type'] : []), ...(lane && file.lanes?.length ? ['Lane'] : []), ...roleHeadings(file.roles, !!opts.roleIds), ...(details ? ['Description', 'SLA', 'Notes'] : [])]
  const rows = steps.map((s) => [
    s.id,
    s.label,
    ...(opts.allSteps ? [s.type] : []),
    ...(lane && file.lanes?.length ? [laneName(s)] : []),
    ...file.roles.map((r) => lettersText(LETTERS.filter((l) => s.raci?.[l]?.includes(r.id)))),
    ...(details ? [s.description ?? '', s.sla ?? '', s.notes ?? ''] : []),
  ])
  const warnings = ['Links between steps and the layout are not part of a table.']
  return { text: csvText([head, ...rows], opts.delimiter ?? ','), warnings }
}

// ---- import ----

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')
const KNOWN = {
  id: ['stepid', 'id', 'nodeid', 'taskid', 'ref', 'reference', 'stepno', 'stepnumber', 'number', 'no', 'processstepid'],
  label: ['step', 'stepname', 'task', 'taskname', 'activity', 'activityname', 'name', 'processstep', 'title', 'action', 'processstepdescription'],
  type: ['type', 'steptype', 'kind', 'shapetype'],
  lane: ['lane', 'swimlane', 'lanename', 'function', 'functionname'],
  description: ['description', 'details', 'detail', 'desc', 'alttext'],
  sla: ['sla', 'duration', 'timeframe', 'targettime', 'turnaround'],
  notes: ['notes', 'note', 'comments', 'comment', 'remarks'],
  next: ['nextstepid', 'nextstepids', 'nextstep', 'nextsteps', 'next', 'successor', 'successors', 'goesto'],
  connector: ['connectorlabel', 'connectorlabels', 'linklabel', 'linklabels', 'connectortext', 'branchlabel'],
} as const
type Known = keyof typeof KNOWN

export interface TableRow {
  line: number
  id?: string
  label: string
  type?: string
  lane?: string
  description?: string
  sla?: string
  notes?: string
  /** the ids of the steps that come next, and what to call the links to them (Visio's Next Step ID and Connector Label) */
  next?: string
  connector?: string
  /** letters by role column index (into RaciTable.roleCols) */
  letters: Letter[][]
  extra: Record<string, string>
}
export interface RoleColumn { name: string; id?: string }
export interface RaciTable {
  rows: TableRow[]
  roleCols: RoleColumn[]
  has: Record<Known, boolean>
  warnings: string[]
  /** letters that came as a column of names (Responsible, Accountable...): each says who holds that letter, so it replaces the step's own */
  listLetters: Letter[]
}

/** "AP Clerk [clerk]" -> name and id. */
export function splitHeading(h: string): RoleColumn {
  const m = h.trim().match(/^(.*?)\s*\[([A-Za-z][A-Za-z0-9_-]*)\]$/)
  return m && m[1] ? { name: m[1].trim(), id: m[2] } : { name: h.trim() }
}

/** "Responsible", "Accountable (A)", "Resp." -> R, A, C or I. Nothing when the heading names none, or several. */
function headingLetter(h: string): Letter | null {
  const found = new Set<Letter>()
  for (const m of h.toLowerCase().matchAll(/\b(responsible|accountable|consulted|informed|resp|acct|consult|inform)\b/g)) found.add(WORDS[m[1]])
  return found.size === 1 ? [...found][0] : null
}

/** The names in one cell of a "who" column: "Finance, Legal" -> two roles. Blanks and "n/a" are nobody. */
function namesIn(cell: string): string[] {
  return cell
    .split(/\s*(?:[,;|\n]|\s\/\s)\s*/)
    .map((x) => x.trim().replace(/\s+/g, ' '))
    .filter((x) => x && !/^(-+|–|—|n\/?a|none|nil|tbd|\?)$/i.test(x))
}

/** Reads a table of rows (header first) into steps and RACI letters. Shared by CSV and Markdown. */
export function readTable(grid: string[][]): RaciTable {
  const warnings: string[] = []
  const header = (grid[0] ?? []).map((h) => h.trim())
  const body = grid.slice(1)
  const kind = new Map<number, Known>()
  const taken = new Set<Known>()
  header.forEach((h, i) => {
    const n = norm(h)
    for (const k of Object.keys(KNOWN) as Known[]) if (!taken.has(k) && (KNOWN[k] as readonly string[]).includes(n)) (kind.set(i, k), taken.add(k))
  })

  // Two shapes of RACI table. A matrix has one column per role, with letters in the cells. A list has one column
  // per letter (Responsible, Accountable...), with the names of the people or roles in the cells.
  const listCols: { col: number; letter: Letter; name: string }[] = []
  header.forEach((h, i) => {
    const letter = h && !kind.has(i) ? headingLetter(h) : null
    if (!letter) return
    let letters = 0
    let words = 0
    for (const r of body) {
      const v = (r[i] ?? '').trim()
      if (!v) continue
      if (parseLetters(v)) letters++
      else words++
    }
    // a column of R, A, C, I marks is a role that happens to be called "Responsible", not a list of names
    if (words > 0 || letters === 0) listCols.push({ col: i, letter, name: h })
  })
  const isList = (i: number) => listCols.some((c) => c.col === i)

  if (!taken.has('label')) {
    const first = header.findIndex((h, i) => h && !kind.has(i) && !isList(i))
    if (first >= 0) (kind.set(first, 'label'), taken.add('label'))
  }
  const labelCol = [...kind].find(([, k]) => k === 'label')?.[0]
  if (labelCol === undefined) return { rows: [], roleCols: [], has: Object.fromEntries(Object.keys(KNOWN).map((k) => [k, false])) as Record<Known, boolean>, warnings: ['No column holds the step names.'], listLetters: [] }

  const roleCols: (RoleColumn & { col: number })[] = []
  const extraCols: { col: number; name: string }[] = []
  header.forEach((h, i) => {
    if (!h || kind.has(i) || isList(i)) return
    let good = 0
    let bad = 0
    for (const r of body) {
      const v = (r[i] ?? '').trim()
      if (!v) continue
      if (parseLetters(v)) good++
      else bad++
    }
    if (good === 0 && bad > 0) extraCols.push({ col: i, name: h })
    else roleCols.push({ ...splitHeading(h), col: i })
  })

  const rows: TableRow[] = []
  const bad: string[] = []
  const found: RoleColumn[] = [] // roles named in the list columns, in order of first appearance
  const foundAt = new Map<string, number>()
  const hits: Map<number, Set<Letter>>[] = [] // per row: role (index in found) -> its letters
  body.forEach((r, n) => {
    const cell = (c: number | undefined) => (c === undefined ? '' : (r[c] ?? '').trim())
    const at = (k: Known) => cell([...kind].find(([, x]) => x === k)?.[0])
    const label = at('label')
    if (!label && !at('id')) return
    const letters = roleCols.map((rc) => {
      const v = cell(rc.col)
      const parsed = parseLetters(v)
      if (!parsed) bad.push(`Row ${n + 2}, ${rc.name}: could not read "${v}" as R, A, C or I`)
      return parsed ?? []
    })
    const here = new Map<number, Set<Letter>>()
    for (const l of ['R', 'A', 'C', 'I'] as Letter[]) {
      for (const lc of listCols.filter((c) => c.letter === l)) {
        for (const name of namesIn(cell(lc.col))) {
          const key = name.toLowerCase()
          if (!foundAt.has(key)) (foundAt.set(key, found.length), found.push({ name }))
          const k = foundAt.get(key)!
          here.set(k, (here.get(k) ?? new Set()).add(l))
        }
      }
    }
    hits.push(here)
    const extra: Record<string, string> = {}
    for (const e of extraCols) if (cell(e.col)) extra[e.name] = cell(e.col)
    rows.push({
      line: n + 2,
      id: at('id') || undefined,
      label,
      type: at('type') || undefined,
      lane: at('lane') || undefined,
      description: at('description') || undefined,
      sla: at('sla') || undefined,
      notes: at('notes') || undefined,
      next: at('next') || undefined,
      connector: at('connector') || undefined,
      letters,
      extra,
    })
  })
  // the roles found in the list columns follow the matrix ones, so every row has a letters entry for every role
  found.forEach((f) => roleCols.push({ ...f, col: -1 }))
  rows.forEach((row, n) => found.forEach((_, k) => row.letters.push(LETTERS.filter((l) => hits[n].get(k)?.has(l)))))
  if (bad.length) warnings.push(...bad.slice(0, 5), ...(bad.length > 5 ? [`…and ${bad.length - 5} more cells that were not R, A, C or I`] : []))
  if (listCols.length) {
    const named = [...new Set(listCols.map((c) => c.name))].map((x) => `“${x}”`)
    const list = named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named[0]
    warnings.push(`The ${list} ${named.length > 1 ? 'columns hold' : 'column holds'} names: ${found.length === 1 ? 'one role was' : `${found.length} roles were`} made from them.`)
  }
  if (extraCols.length) warnings.push(`Kept as extra fields on each step: ${extraCols.map((c) => c.name).join(', ')}`)
  const listLetters = (['R', 'A', 'C', 'I'] as Letter[]).filter((l) => listCols.some((c) => c.letter === l))
  return { rows, roleCols, has: Object.fromEntries((Object.keys(KNOWN) as Known[]).map((k) => [k, taken.has(k)])) as Record<Known, boolean>, warnings, listLetters }
}

const typeFrom = (v: string | undefined): string => {
  const t = (v ?? '').trim().toLowerCase()
  if (/^(start\s*[/-]\s*end|terminator|terminal)/.test(t)) return 'terminator'
  if (/^(start|begin|trigger)/.test(t)) return 'start'
  if (/^(end|finish|stop)/.test(t)) return 'end'
  if (/^(decision|gateway|choice|if|check\?)/.test(t)) return 'decision'
  return 'task'
}

/** Builds a process from a table: one step per row, linked in row order, lanes from a Lane column. */
export function processFromTable(t: RaciTable, name: string): ImportResult {
  const warnings = [...t.warnings]
  if (!t.rows.length) throw new Error('No steps found. The first row should hold column headings, with one step per row below it.')
  const roles: Role[] = []
  for (const c of t.roleCols) roles.push({ id: uniqueId(roles.map((r) => r.id), c.id ?? slug(c.name, 'role')), name: c.name })
  const lanes: Lane[] = []
  for (const r of t.rows) if (r.lane && !lanes.some((l) => l.name === r.lane)) lanes.push({ id: uniqueId(lanes.map((l) => l.id), slug(r.lane, 'lane')), name: r.lane })
  const nodes: Step[] = []
  for (const r of t.rows) {
    const id = r.id && ID_PATTERN.test(r.id) && !nodes.some((n) => n.id === r.id) ? r.id : uniqueId(nodes.map((n) => n.id), slug(r.label || r.id || 'step', 'step'))
    const raci: Step['raci'] = {}
    r.letters.forEach((ls, i) => ls.forEach((l) => (raci[l] = [...(raci[l] ?? []), roles[i].id])))
    nodes.push({
      id,
      type: typeFrom(r.type),
      label: r.label || r.id || id,
      ...(r.lane ? { lane: lanes.find((l) => l.name === r.lane)!.id } : {}),
      ...(r.description ? { description: r.description } : {}),
      ...(r.sla ? { sla: r.sla } : {}),
      ...(r.notes ? { notes: r.notes } : {}),
      ...(Object.keys(raci).length ? { raci } : {}),
      ...(Object.keys(r.extra).length ? { metadata: { ...r.extra } } : {}),
    })
  }
  let edges: Link[] = []
  if (t.has.next) {
    // a column of next-step ids (Visio's flowchart table): "3" or "4, 5", with the labels of those links in the same order
    const byId = new Map<string, string>()
    t.rows.forEach((r, i) => r.id && byId.set(r.id.toLowerCase(), nodes[i].id))
    const list = (v?: string) => (v ?? '').split(/\s*[,;]\s*/).map((x) => x.trim()).filter(Boolean)
    t.rows.forEach((r, i) => {
      const next = list(r.next)
      const labels = next.length === 1 ? [(r.connector ?? '').trim()] : list(r.connector)
      next.forEach((raw, k) => {
        const to = byId.get(raw.toLowerCase())
        if (!to) return void warnings.push(`Row ${r.line}: the next step “${raw}” is not in the table.`)
        if (to === nodes[i].id) return
        edges.push({ id: `e${edges.length + 1}`, source: nodes[i].id, target: to, ...(labels[k] ? { label: labels[k] } : {}) })
      })
    })
    if (edges.length) warnings.unshift('Steps were linked by the next-step column.')
  }
  if (!edges.length) {
    edges = nodes.slice(1).flatMap((n, i) => (nodes[i].type === 'end' || n.type === 'start' ? [] : [{ id: `e${i + 1}`, source: nodes[i].id, target: n.id }]))
    if (nodes.length > 1) warnings.unshift('Steps were linked in row order. Draw branches and loops on the diagram.')
  }
  // a start/end shape is a start when nothing leads to it and an end when it leads nowhere
  for (const n of nodes) {
    if (n.type !== 'terminator') continue
    const into = edges.some((e) => e.target === n.id)
    const out = edges.some((e) => e.source === n.id)
    n.type = out && !into ? 'start' : into && !out ? 'end' : 'task'
  }
  const file: ProcessFile = { schemaVersion: 1, id: slug(name, 'process'), name, roles, ...(lanes.length ? { lanes } : {}), nodes, edges }
  return { file: tidy(file), warnings }
}

export function fromRaciCsv(text: string, name = 'Imported table'): ImportResult {
  return processFromTable(readTable(parseCsv(text)), name)
}

/** Applies the RACI letters (and details) of a table to the steps of an open process. */
export function mergeTable(file: ProcessFile, t: RaciTable): ImportResult & { updated: number } {
  const warnings = [...t.warnings]
  let next = file
  const colRole: string[] = []
  for (const c of t.roleCols) {
    const found = next.roles.find((r) => (c.id && r.id === c.id) || r.name.toLowerCase() === c.name.toLowerCase())
    if (found) colRole.push(found.id)
    else {
      const added = addRole(next, c.name)
      next = added.file
      colRole.push(added.id)
      warnings.push(`Added the role "${c.name}"`)
    }
  }
  let updated = 0
  const matched = new Set<string>()
  for (const row of t.rows) {
    const step = next.nodes.find((n) => !matched.has(n.id) && ((row.id && n.id === row.id) || (!row.id && n.label.trim().toLowerCase() === row.label.toLowerCase())))
      ?? next.nodes.find((n) => !matched.has(n.id) && n.label.trim().toLowerCase() === row.label.toLowerCase())
    if (!step) {
      warnings.push(`Row ${row.line}: no step called "${row.label || row.id}"`)
      continue
    }
    matched.add(step.id)
    let s = step
    const raci = { ...s.raci }
    for (const l of t.listLetters) delete raci[l]
    colRole.forEach((roleId, i) => {
      for (const l of LETTERS) {
        const list = (raci[l] ?? []).filter((x) => x !== roleId)
        if (row.letters[i].includes(l)) list.push(roleId)
        if (list.length) raci[l] = list
        else delete raci[l]
      }
    })
    s = { ...s, raci: Object.keys(raci).length ? raci : undefined }
    if (t.has.description) s = { ...s, description: row.description }
    if (t.has.sla) s = { ...s, sla: row.sla }
    if (t.has.notes) s = { ...s, notes: row.notes }
    if (JSON.stringify(s) !== JSON.stringify(step)) updated++
    next = { ...next, nodes: next.nodes.map((n) => (n.id === s.id ? s : n)) }
  }
  return { file: next, warnings, updated }
}
