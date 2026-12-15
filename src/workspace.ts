// Edits on the workspace file (shared roles and the people who fill them). Pure, like model.ts:
// every function returns a new file and nothing is changed in place.
import { ID_PATTERN, slug, uniqueId } from './model'
import type { Person, ProcessFile, Role, WorkspaceFile } from './types'

/** The one workspace file at the root of a folder, repository or browser store. */
export const WORKSPACE_FILE = 'workspace.raci-workspace.json'
/** Longest picture kept inside the file (a data: URL); bigger pictures bloat every commit. */
export const MAX_ICON_CHARS = 60_000

export function blankWorkspace(name = 'Workspace'): WorkspaceFile {
  return { schemaVersion: 1, kind: 'workspace', id: slug(name, 'workspace'), name, roles: [], people: [] }
}

// ---- shared roles ----

export function addWorkspaceRole(ws: WorkspaceFile, name: string, department?: string): { ws: WorkspaceFile; id: string } {
  const id = uniqueId(ws.roles.map((r) => r.id), slug(name, 'role'))
  const role: Role = { id, name: name.trim() || 'New role', ...(department?.trim() ? { department: department.trim() } : {}) }
  return { ws: { ...ws, roles: [...ws.roles, role] }, id }
}

export function updateWorkspaceRole(ws: WorkspaceFile, id: string, patch: Partial<Pick<Role, 'name' | 'department'>>): WorkspaceFile {
  return {
    ...ws,
    roles: ws.roles.map((r) => {
      if (r.id !== id) return r
      const next = { ...r, ...patch }
      if (!next.department?.trim()) delete next.department
      return next
    }),
  }
}

/** Removes a role and takes it off every person. Processes keep their own copy of the role. */
export function deleteWorkspaceRole(ws: WorkspaceFile, id: string): WorkspaceFile {
  return {
    ...ws,
    roles: ws.roles.filter((r) => r.id !== id),
    people: ws.people.map((p) => (p.roles.includes(id) ? { ...p, roles: p.roles.filter((r) => r !== id) } : p)),
  }
}

export function moveWorkspaceRole(ws: WorkspaceFile, id: string, delta: number): WorkspaceFile {
  const from = ws.roles.findIndex((r) => r.id === id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= ws.roles.length) return ws
  const roles = [...ws.roles]
  roles.splice(to, 0, roles.splice(from, 1)[0])
  return { ...ws, roles }
}

// ---- people ----

export interface PersonDraft { name: string; email?: string; phone?: string; title?: string; icon?: string; color?: string; roles?: string[]; notes?: string }

const clean = (p: Person): Person => {
  const out: Person = { ...p, name: p.name.trim() || 'Unnamed' }
  for (const k of ['email', 'phone', 'title', 'icon', 'color', 'notes'] as const) {
    const v = out[k]
    if (typeof v === 'string' && !v.trim()) delete out[k]
    else if (typeof v === 'string') out[k] = v.trim()
  }
  return out
}

export function addPerson(ws: WorkspaceFile, draft: PersonDraft): { ws: WorkspaceFile; id: string } {
  const id = uniqueId(ws.people.map((p) => p.id), slug(draft.name, 'person'))
  const known = new Set(ws.roles.map((r) => r.id))
  const person = clean({ ...draft, id, roles: (draft.roles ?? []).filter((r) => known.has(r)) })
  return { ws: { ...ws, people: [...ws.people, person] }, id }
}

export function updatePerson(ws: WorkspaceFile, id: string, patch: Partial<PersonDraft>): WorkspaceFile {
  const known = new Set(ws.roles.map((r) => r.id))
  return {
    ...ws,
    people: ws.people.map((p) => {
      if (p.id !== id) return p
      const next = { ...p, ...patch } as Person
      next.roles = [...new Set(next.roles.filter((r) => known.has(r)))]
      return clean(next)
    }),
  }
}

export const deletePerson = (ws: WorkspaceFile, id: string): WorkspaceFile => ({ ...ws, people: ws.people.filter((p) => p.id !== id) })

export const peopleForRole = (ws: WorkspaceFile, roleId: string): Person[] => ws.people.filter((p) => p.roles.includes(roleId))
export const rolesOfPerson = (ws: WorkspaceFile, personId: string): Role[] => {
  const p = ws.people.find((x) => x.id === personId)
  return p ? ws.roles.filter((r) => p.roles.includes(r.id)) : []
}

/** Up to two capital letters for a name, shown when a person has no icon. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  const first = [...words[0]][0] ?? ''
  const last = words.length > 1 ? [...words[words.length - 1]][0] ?? '' : ''
  return (first + last).toUpperCase()
}

/** An icon the file can hold: a few characters (an emoji) or a small picture. */
export function validIcon(icon: string): boolean {
  if (icon.startsWith('data:image/')) return icon.length <= MAX_ICON_CHARS
  return [...icon].length <= 8
}

// ---- joining processes to the workspace ----

/** The workspace role that a process role stands for: same id first, then same name. */
export function workspaceRoleFor(ws: WorkspaceFile, role: Role): Role | undefined {
  return ws.roles.find((r) => r.id === role.id) ?? ws.roles.find((r) => r.name.trim().toLowerCase() === role.name.trim().toLowerCase())
}

/** People filling a process role, found through the workspace. */
export function peopleForProcessRole(ws: WorkspaceFile, role: Role): Person[] {
  const shared = workspaceRoleFor(ws, role)
  return shared ? peopleForRole(ws, shared.id) : []
}

/** Adds the roles of a process that the workspace does not know yet. Keeps the process's ids when free. */
export function adoptRoles(ws: WorkspaceFile, file: ProcessFile): { ws: WorkspaceFile; added: string[] } {
  let next = ws
  const added: string[] = []
  for (const role of file.roles) {
    if (workspaceRoleFor(next, role)) continue
    const id = uniqueId(next.roles.map((r) => r.id), role.id)
    next = { ...next, roles: [...next.roles, { ...role, id }] }
    added.push(role.name)
  }
  return { ws: next, added }
}

/** Adds the workspace roles a process lacks, with the workspace's ids so they match. */
export function importRoles(file: ProcessFile, ws: WorkspaceFile, ids: string[]): ProcessFile {
  const roles = [...file.roles]
  const has = (r: Role) => roles.some((x) => x.id === r.id || x.name.trim().toLowerCase() === r.name.trim().toLowerCase())
  for (const id of ids) {
    const shared = ws.roles.find((r) => r.id === id)
    if (shared && !has(shared)) roles.push({ ...shared })
  }
  return roles.length === file.roles.length ? file : { ...file, roles }
}

// ---- files ----

const KEYS = {
  file: ['$schema', 'schemaVersion', 'kind', 'id', 'name', 'roles', 'people', 'metadata'],
  role: ['id', 'name', 'department', 'metadata'],
  person: ['id', 'name', 'title', 'email', 'phone', 'icon', 'color', 'roles', 'notes', 'metadata'],
}
function ordered(o: object, keys: string[]): Record<string, unknown> {
  const src = o as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of keys) if (src[k] !== undefined) out[k] = src[k]
  for (const k of Object.keys(src)) if (!(k in out) && src[k] !== undefined) out[k] = src[k]
  return out
}

export function serializeWorkspace(ws: WorkspaceFile): string {
  const out = ordered(ws, KEYS.file)
  out.roles = ws.roles.map((r) => ordered({ ...r, name: r.name || r.id }, KEYS.role))
  out.people = ws.people.map((p) => ordered({ ...p, name: p.name || p.id }, KEYS.person))
  return JSON.stringify(out, null, 2) + '\n'
}

export function workspaceProblems(data: unknown): string[] {
  const out: string[] = []
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  const id = (v: unknown, what: string) => {
    if (typeof v !== 'string' || !ID_PATTERN.test(v)) out.push(`${what} needs an id of letters, digits, - or _ that starts with a letter (got ${JSON.stringify(v)})`)
  }
  if (!isObj(data)) return ['Not a workspace file']
  if (data.schemaVersion !== 1) out.push(data.schemaVersion === undefined ? 'Missing schemaVersion' : `Unsupported schemaVersion ${JSON.stringify(data.schemaVersion)} (this app reads version 1)`)
  if (data.kind !== 'workspace') out.push('This is not a workspace file (kind must be "workspace")')
  id(data.id, 'The workspace')
  for (const key of ['roles', 'people'] as const) if (!Array.isArray(data[key])) out.push(`"${key}" must be a list`)
  const list = (key: string) => (Array.isArray(data[key]) ? (data[key] as unknown[]) : [])
  list('roles').forEach((r, i) => {
    if (!isObj(r)) return void out.push(`Role ${i + 1} is not an object`)
    id(r.id, `Role ${i + 1}`)
    if (typeof r.name !== 'string' || !r.name) out.push(`Role "${String(r.id)}" needs a name`)
  })
  list('people').forEach((p, i) => {
    if (!isObj(p)) return void out.push(`Person ${i + 1} is not an object`)
    id(p.id, `Person ${i + 1}`)
    const who = `Person "${String(p.id)}"`
    if (typeof p.name !== 'string' || !p.name) out.push(`${who} needs a name`)
    for (const k of ['email', 'phone', 'title', 'icon', 'color', 'notes']) if (p[k] !== undefined && typeof p[k] !== 'string') out.push(`${who} ${k} must be text`)
    if (typeof p.icon === 'string' && !validIcon(p.icon)) out.push(`${who} icon must be a few characters or a small picture`)
    if (!(Array.isArray(p.roles) && p.roles.every((x) => typeof x === 'string'))) out.push(`${who} roles must be a list of role ids`)
  })
  return out
}

export function workspaceIntegrity(ws: WorkspaceFile): string[] {
  const out: string[] = []
  const dupes = (items: { id: string }[], what: string) => {
    const seen = new Set<string>()
    for (const i of items) {
      if (seen.has(i.id)) out.push(`Duplicate ${what} id "${i.id}"`)
      seen.add(i.id)
    }
  }
  dupes(ws.roles, 'role')
  dupes(ws.people, 'person')
  const roles = new Set(ws.roles.map((r) => r.id))
  for (const p of ws.people) for (const r of p.roles) if (!roles.has(r)) out.push(`Person "${p.id}" fills missing role "${r}"`)
  return out
}

const summarize = (list: string[]) => list.slice(0, 5).join('. ') + (list.length > 5 ? ` (and ${list.length - 5} more)` : '')

export function checkWorkspace(data: unknown): WorkspaceFile {
  const shape = workspaceProblems(data)
  if (shape.length) throw new Error(summarize(shape))
  const ws = data as WorkspaceFile
  const refs = workspaceIntegrity(ws)
  if (refs.length) throw new Error(summarize(refs))
  return ws
}

export function parseWorkspace(text: string): WorkspaceFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Not valid JSON')
  }
  return checkWorkspace(data)
}
