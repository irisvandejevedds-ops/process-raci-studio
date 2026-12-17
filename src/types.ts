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
/** The shapes a legend can explain, which are also the shapes a step can be drawn as in an exported drawing. */
export const SHAPES = ['task', 'subprocess', 'decision', 'terminator', 'document', 'database', 'note', 'group'] as const
export type ShapeKind = (typeof SHAPES)[number]
/** One entry of the drawing's key: what a shape and colour stand for. */
export interface LegendItem { label: string; shape: ShapeKind; color?: string; /** kept, but not drawn */ off?: boolean; /** ties blocks to this entry, once it has been edited */ id?: string; /** blocks of this kind grow to show their whole name */ grow?: boolean }
/** How a step is drawn when it differs from the plain shape for its type (kept in the step's `metadata.look`). */
export interface Look { shape?: ShapeKind; color?: string; /** the id of the legend entry it follows */ entry?: string }
export const lookOf = (s: Step): Look => (s.metadata?.look ?? {}) as Look
/** The shape a step is drawn as: the one chosen for it, or else a diamond for a decision. */
export const drawnShape = (s: Step): ShapeKind | undefined => lookOf(s).shape ?? (s.type === 'decision' ? 'decision' : undefined)
export interface ProcessFile {
  schemaVersion: 1
  id: string
  name?: string
  description?: string
  /** the heading shown on the diagram and on exported drawings */
  title?: string
  legend?: LegendItem[]
  roles: Role[]
  lanes?: Lane[]
  nodes: Step[]
  edges: Link[]
  comments?: Comment[]
  metadata?: Record<string, unknown>
}

/** A step that should carry RACI assignments (tasks, custom types, or anything already assigned). */
/** A box that stands for something outside this process (or a group drawn around steps), not work to be assigned. */
export const isNeighbour = (s: Step) => ['junction', 'group', 'external-process', 'active-process'].includes(s.metadata?.kind as string)
export const needsRaci = (s: Step) => (s.type === 'task' || s.type.startsWith('x-')) && !(!s.raci && (isNeighbour(s) || !!s.opens))
export const hasRaci = (s: Step) => needsRaci(s) || !!s.raci
