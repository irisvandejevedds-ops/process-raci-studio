// The process file (see process-raci.schema.json) and the adapter that places it on the canvas.

export const LETTERS = ['A', 'R', 'C', 'I'] as const
export type Letter = (typeof LETTERS)[number]
export type Raci = Partial<Record<Letter, string[]>>

export interface Role { id: string; name: string; department?: string; metadata?: Record<string, unknown> }
export interface Lane { id: string; name: string; roles?: string[]; metadata?: Record<string, unknown> }
export interface Point { x: number; y: number }
export interface Step {
  id: string
  type: string
  label: string
  lane?: string
  position?: Point
  description?: string
  sla?: string
  notes?: string
  raci?: Raci
  metadata?: Record<string, unknown>
}
export interface Link { id: string; source: string; target: string; label?: string; condition?: string }
export interface ProcessFile {
  schemaVersion: 1
  id: string
  name?: string
  roles: Role[]
  lanes?: Lane[]
  nodes: Step[]
  edges: Link[]
  metadata?: Record<string, unknown>
}

export const LABEL_W = 40
export const LANE_H = 140
export const NODE_W = 136
export const NODE_H = 58
const COL_W = 172
const PAD = 20

export interface Band { id?: string; name: string; y: number }

/** One horizontal band per lane, plus one for steps that have no lane. */
export function bands(file: ProcessFile): Band[] {
  const lanes = file.lanes ?? []
  const out: Band[] = lanes.map((l, i) => ({ id: l.id, name: l.name, y: i * LANE_H }))
  if (lanes.length && file.nodes.some((n) => !lanes.some((l) => l.id === n.lane))) {
    out.push({ name: 'No lane', y: out.length * LANE_H })
  }
  return out
}

/** Column of each step: longest path from a start, ignoring edges that close a loop. */
function columns(file: ProcessFile): Map<string, number> {
  const next = new Map<string, string[]>(file.nodes.map((n) => [n.id, []]))
  for (const e of file.edges) next.get(e.source)?.push(e.target)
  const state = new Map<string, 'open' | 'done'>()
  const loops = new Set<string>()
  const order: string[] = []
  const visit = (id: string) => {
    state.set(id, 'open')
    for (const t of next.get(id) ?? []) {
      if (state.get(t) === 'open') loops.add(`${id}>${t}`)
      else if (!state.has(t) && next.has(t)) visit(t)
    }
    state.set(id, 'done')
    order.unshift(id)
  }
  for (const n of file.nodes) if (!state.has(n.id)) visit(n.id)
  const col = new Map(file.nodes.map((n) => [n.id, 0]))
  for (const id of order) {
    for (const t of next.get(id) ?? []) {
      if (!loops.has(`${id}>${t}`) && col.has(t)) col.set(t, Math.max(col.get(t)!, col.get(id)! + 1))
    }
  }
  return col
}

/** Canvas coordinates of every step. File positions are relative to the step's lane. */
export function placements(file: ProcessFile): Map<string, Point> {
  const all = bands(file)
  const col = columns(file)
  return new Map(
    file.nodes.map((n) => {
      const band = all.find((b) => b.id === n.lane) ?? all[all.length - 1]
      const rel = n.position ?? { x: PAD + col.get(n.id)! * COL_W, y: (LANE_H - NODE_H) / 2 }
      return [n.id, { x: (band ? LABEL_W : 0) + rel.x, y: (band?.y ?? 0) + rel.y }]
    }),
  )
}

export function updateStep(file: ProcessFile, id: string, change: (s: Step) => Step): ProcessFile {
  return { ...file, nodes: file.nodes.map((n) => (n.id === id ? change(n) : n)) }
}

/** A drag on the canvas, written back as lane plus lane-relative position. */
export function moveStep(file: ProcessFile, id: string, at: Point): ProcessFile {
  const all = bands(file)
  if (!all.length) {
    return updateStep(file, id, (s) => ({ ...s, position: { x: Math.round(at.x), y: Math.round(at.y) } }))
  }
  const index = Math.min(all.length - 1, Math.max(0, Math.floor((at.y + NODE_H / 2) / LANE_H)))
  const band = all[index]
  const position = {
    x: Math.max(4, Math.round(at.x - LABEL_W)),
    y: Math.min(LANE_H - NODE_H - 4, Math.max(4, Math.round(at.y - band.y))),
  }
  return updateStep(file, id, (s) => ({ ...s, lane: band.id, position }))
}

export function changeLane(file: ProcessFile, id: string, lane: string | undefined): ProcessFile {
  const at = placements(file).get(id)!
  const position = { x: Math.max(4, at.x - LABEL_W), y: (LANE_H - NODE_H) / 2 }
  return updateStep(file, id, (s) => ({ ...s, lane, position }))
}

export function lettersFor(step: Step, role: string): Letter[] {
  return LETTERS.filter((l) => step.raci?.[l]?.includes(role))
}

export function setLetters(step: Step, role: string, letters: Letter[]): Step {
  const raci: Raci = {}
  for (const l of LETTERS) {
    const current = step.raci?.[l] ?? []
    const has = current.includes(role)
    const want = letters.includes(l)
    const list = want && !has ? [...current, role] : !want && has ? current.filter((r) => r !== role) : current
    if (list.length) raci[l] = list
  }
  return { ...step, raci: Object.keys(raci).length ? raci : undefined }
}

const CYCLE: Letter[][] = [[], ['R'], ['A'], ['A', 'R'], ['C'], ['I']]

/** The value a matrix cell takes when tapped. */
export function nextLetters(current: Letter[]): Letter[] {
  const at = CYCLE.findIndex((c) => c.join() === current.join())
  return at < 0 ? [] : CYCLE[(at + 1) % CYCLE.length]
}

export function warnings(file: ProcessFile): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const s of file.nodes) {
    if (s.type !== 'task') continue
    const list: string[] = []
    const a = s.raci?.A?.length ?? 0
    const r = s.raci?.R ?? []
    if (a === 0) list.push('No Accountable')
    if (a > 1) list.push('More than one Accountable')
    if (r.length === 0) list.push('No Responsible')
    const lane = file.lanes?.find((l) => l.id === s.lane)
    if (lane?.roles?.length && r.some((id) => !lane.roles!.includes(id))) list.push('Responsible role is outside this lane')
    if (list.length) out.set(s.id, list)
  }
  return out
}

export const STEP_TYPES = ['task', 'decision', 'start', 'end'] as const

function freshId(taken: Set<string>, prefix: string): string {
  let n = taken.size + 1
  while (taken.has(`${prefix}${n}`)) n++
  return `${prefix}${n}`
}

/** A new step at the end of the given lane (or the first lane). */
export function addStep(file: ProcessFile, type: string, lane?: string): { file: ProcessFile; id: string } {
  const id = freshId(new Set(file.nodes.map((n) => n.id)), 'step')
  const target = lane ?? file.lanes?.[0]?.id
  const inLane = placements(file)
  const right = Math.max(0, ...file.nodes.filter((n) => n.lane === target).map((n) => (inLane.get(n.id)?.x ?? 0) + NODE_W + 36 - (target ? LABEL_W : 0)))
  const step: Step = {
    id,
    type,
    label: type === 'task' ? 'New step' : type[0].toUpperCase() + type.slice(1),
    lane: target,
    position: { x: Math.max(PAD, right), y: (LANE_H - NODE_H) / 2 },
  }
  return { file: { ...file, nodes: [...file.nodes, step] }, id }
}

/** Removes a step and every link that touches it. */
export function deleteStep(file: ProcessFile, id: string): ProcessFile {
  return {
    ...file,
    nodes: file.nodes.filter((n) => n.id !== id),
    edges: file.edges.filter((e) => e.source !== id && e.target !== id),
  }
}

export function addLink(file: ProcessFile, source: string, target: string): ProcessFile {
  if (source === target || file.edges.some((e) => e.source === source && e.target === target)) return file
  const id = freshId(new Set(file.edges.map((e) => e.id)), 'link')
  return { ...file, edges: [...file.edges, { id, source, target }] }
}

export function deleteLink(file: ProcessFile, id: string): ProcessFile {
  return { ...file, edges: file.edges.filter((e) => e.id !== id) }
}

export function setLinkLabel(file: ProcessFile, id: string, label: string): ProcessFile {
  return { ...file, edges: file.edges.map((e) => (e.id === id ? { ...e, label: label || undefined } : e)) }
}

/** Structural problems in a process file that the canvas cannot cope with. Empty means loadable. */
export function integrity(file: ProcessFile): string[] {
  const out: string[] = []
  const dupes = (items: { id: string }[], what: string) => {
    const seen = new Set<string>()
    for (const i of items) {
      if (seen.has(i.id)) out.push(`Duplicate ${what} id "${i.id}"`)
      seen.add(i.id)
    }
  }
  dupes(file.roles, 'role')
  dupes(file.lanes ?? [], 'lane')
  dupes(file.nodes, 'step')
  dupes(file.edges, 'link')
  const roles = new Set(file.roles.map((r) => r.id))
  const steps = new Set(file.nodes.map((n) => n.id))
  const lanes = new Set((file.lanes ?? []).map((l) => l.id))
  for (const e of file.edges) {
    if (!steps.has(e.source)) out.push(`Link "${e.id}" starts at missing step "${e.source}"`)
    if (!steps.has(e.target)) out.push(`Link "${e.id}" ends at missing step "${e.target}"`)
  }
  for (const n of file.nodes) {
    if (n.lane && !lanes.has(n.lane)) out.push(`Step "${n.id}" is in missing lane "${n.lane}"`)
    for (const l of LETTERS) {
      for (const r of n.raci?.[l] ?? []) if (!roles.has(r)) out.push(`Step "${n.id}" ${l} uses missing role "${r}"`)
    }
  }
  for (const l of file.lanes ?? []) {
    for (const r of l.roles ?? []) if (!roles.has(r)) out.push(`Lane "${l.id}" lists missing role "${r}"`)
  }
  return out
}

/** Parses a .raci.json text. Throws an Error with a readable message. */
export function parseProcess(text: string): ProcessFile {
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new Error('Not valid JSON') }
  const f = data as Partial<ProcessFile> | null
  if (!f || typeof f !== 'object') throw new Error('Not a process file')
  if (f.schemaVersion !== 1) throw new Error('Unsupported or missing schemaVersion (expected 1)')
  if (typeof f.id !== 'string' || !Array.isArray(f.roles) || !Array.isArray(f.nodes) || !Array.isArray(f.edges)) {
    throw new Error('Needs id, roles, nodes and edges')
  }
  const file = f as ProcessFile
  const problems = integrity(file)
  if (problems.length) throw new Error(problems.slice(0, 5).join('. ') + (problems.length > 5 ? ` (and ${problems.length - 5} more)` : ''))
  return file
}
