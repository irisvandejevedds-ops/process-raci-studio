// The process file (see process-raci.schema.json). Pure data, no behaviour.

export const LETTERS = ['A', 'R', 'C', 'I'] as const
export type Letter = (typeof LETTERS)[number]
export type Raci = Partial<Record<Letter, string[]>>

/**
 * task, decision, start and end are the flowchart basics. A document is a record the process makes or uses (it is listed
 * in the Records tab); a process is a step that stands for another process.
 */
export const STEP_TYPES = ['task', 'decision', 'start', 'end', 'document', 'process'] as const

export interface Role { id: string; name: string; department?: string; metadata?: Record<string, unknown> }
export interface Lane { id: string; name: string; roles?: string[]; metadata?: Record<string, unknown> }
export interface Point { x: number; y: number }
/** A hyperlink or a storage path to something that belongs to a step: a document, a page, a folder. */
export interface Attachment {
  id: string
  title: string
  /** A web address, or a path such as \\server\share\file.docx or /Volumes/Team/plan.pdf */
  url: string
  /** Where it is kept, such as SharePoint or Google Drive. Worked out from the address when empty. */
  platform?: string
}
/** Who may change a document and who may only read it, by role id. */
export interface Access { editors?: string[]; readers?: string[] }
/** Points at another process of the workspace by its id; the path is only a hint for finding the file. */
export interface ProcessRef { process: string; step?: string; path?: string }
/** A hand-off to another process: an end step to the start of another one, or any step to a document in another one. */
export interface Handoff extends ProcessRef { id: string; step: string; label?: string }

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
  /** Hyperlinks and storage paths. On a document step they say where the document is kept. */
  attachments?: Attachment[]
  /** For a document step */
  access?: Access
  /** For a process step: the process it stands for */
  subprocess?: ProcessRef
  handoffs?: Handoff[]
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
export const needsRaci = (s: Step) => s.type === 'task' || s.type === 'document' || s.type === 'process' || s.type.startsWith('x-')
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
/** A named set of processes, such as "Hiring" or "Month end". Groups can sit inside other groups. Processes are named by id, so renaming a file keeps its place. */
export interface ProcessGroup {
  id: string
  name: string
  /** The group this one sits inside. Top-level groups have none. */
  parent?: string
  /** Process ids, in the order shown. A process belongs to one group. */
  processes: string[]
  description?: string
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
  groups?: ProcessGroup[]
  metadata?: Record<string, unknown>
}
