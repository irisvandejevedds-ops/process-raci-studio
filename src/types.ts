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
