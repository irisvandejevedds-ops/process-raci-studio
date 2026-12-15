// The process file (see process-raci.schema.json). Pure data, no behaviour.

export const LETTERS = ['A', 'R', 'C', 'I'] as const
export type Letter = (typeof LETTERS)[number]
export type Raci = Partial<Record<Letter, string[]>>

export const STEP_TYPES = ['task', 'decision', 'document', 'start', 'end'] as const

export interface Role { id: string; name: string; department?: string; metadata?: Record<string, unknown> }
export interface Lane { id: string; name: string; roles?: string[]; metadata?: Record<string, unknown> }
export interface Point { x: number; y: number }
/** A note left on a step, a link or the whole process by an editor or reviewer. Kept apart from the author's own `notes`. */
export interface Comment {
  /** unique on the thing it is on; random, so comments from different people never clash */
  id: string
  author: string
  /** when it was written, ISO date and time */
  at: string
  text: string
  /** the author of the process has dealt with it */
  resolved?: boolean
  /** on a step: the comment is about its RACI, or about its document record, not the step as a whole */
  about?: 'raci' | 'record'
}

/** What is kept about a document block: who looks after it, who may read and edit it, and where it lives. Roles are role ids. The description is the step's own description. */
export interface DocRecord {
  responsible?: string[]
  readers?: string[]
  editors?: string[]
  link?: string
}

export interface Step {
  id: string
  type: string
  label: string
  lane?: string
  position?: Point
  description?: string
  sla?: string
  notes?: string
  /** the id of another process that this step stands for */
  opens?: string
  /** only on document blocks */
  record?: DocRecord
  raci?: Raci
  comments?: Comment[]
  metadata?: Record<string, unknown>
}
export interface Link {
  id: string
  source: string
  target: string
  label?: string
  condition?: string
  comments?: Comment[]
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
  comments?: Comment[]
  metadata?: Record<string, unknown>
}

/** A step that should carry RACI assignments (tasks, custom types, or anything already assigned). */
export const needsRaci = (s: Step) => s.type === 'task' || s.type.startsWith('x-')
export const hasRaci = (s: Step) => needsRaci(s) || !!s.raci
