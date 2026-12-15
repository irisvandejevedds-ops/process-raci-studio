// The process file (see process-raci.schema.json). Pure data, no behaviour.

export const LETTERS = ['A', 'R', 'C', 'I'] as const
export type Letter = (typeof LETTERS)[number]
export type Raci = Partial<Record<Letter, string[]>>

export const STEP_TYPES = ['task', 'decision', 'start', 'end'] as const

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
export interface Link {
  id: string
  source: string
  target: string
  label?: string
  condition?: string
  metadata?: Record<string, unknown>
}
export interface ProcessFile {
  schemaVersion: 1
  id: string
  name?: string
  description?: string
  roles: Role[]
  lanes?: Lane[]
  nodes: Step[]
  edges: Link[]
  metadata?: Record<string, unknown>
}

/** A step that should carry RACI assignments (tasks, custom types, or anything already assigned). */
export const needsRaci = (s: Step) => s.type === 'task' || s.type.startsWith('x-')
export const hasRaci = (s: Step) => needsRaci(s) || !!s.raci

// ---- the workspace file: what is shared by every process in one folder, repository or browser store ----

export interface Person {
  id: string
  name: string
  email?: string
  phone?: string
  title?: string
  /** A short text such as an emoji, or a small picture as a data: URL. Initials are shown when empty. */
  icon?: string
  /** Background colour behind the icon or initials */
  color?: string
  /** The roles this person fills, by workspace role id */
  roles: string[]
  notes?: string
  metadata?: Record<string, unknown>
}
export interface WorkspaceFile {
  schemaVersion: 1
  kind: 'workspace'
  id: string
  name?: string
  /** Roles shared by all processes. A process role with the same id (or name) is the same role. */
  roles: Role[]
  people: Person[]
  metadata?: Record<string, unknown>
}
