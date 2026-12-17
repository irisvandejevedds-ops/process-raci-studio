// Record management: every document block across the processes, as one register.
import type { ProcessFile, Step } from './types'

export interface RecordRow {
  process: string
  processName: string
  /** where the process file is kept, when known */
  path?: string
  step: string
  name: string
  lane?: string
  location: string
  kind: string
  description: string
  responsible: string[]
  readers: string[]
  editors: string[]
  link: string
}

export const isDocument = (s: Step) => s.type === 'document'

/** Every document block in these processes, in process order then reading order. */
export function recordsOf(files: { path?: string; file: ProcessFile }[]): RecordRow[] {
  return files.flatMap(({ path, file }) => {
    const roles = new Map(file.roles.map((r) => [r.id, r.name]))
    const names = (ids?: string[]) => (ids ?? []).map((id) => roles.get(id) ?? id)
    return file.nodes.filter(isDocument).map((s): RecordRow => ({
      process: file.id,
      processName: file.name ?? file.id,
      path,
      step: s.id,
      name: s.label || s.id,
      lane: file.lanes?.find((l) => l.id === s.lane)?.name,
      location: String(s.metadata?.location ?? '') || (file.lanes?.find((l) => l.id === s.lane)?.name ?? ''),
      kind: String(s.metadata?.kind ?? 'document').replace(/-/g, ' '),
      description: s.description ?? '',
      responsible: names(s.record?.responsible),
      readers: names(s.record?.readers),
      editors: names(s.record?.editors),
      link: s.record?.link ?? '',
    }))
  })
}

const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** The register as CSV for Excel: one row per document. */
export function recordsCsv(rows: RecordRow[]): string {
  const head = ['Document', 'Process', 'Lane', 'Responsible', 'Readers', 'Editors', 'Description', 'Link']
  const lines = rows.map((r) => [r.name, r.processName, r.lane ?? '', r.responsible.join('; '), r.readers.join('; '), r.editors.join('; '), r.description, r.link].map(cell).join(','))
  return '\ufeff' + [head.join(','), ...lines].join('\r\n') + '\r\n'
}

/** A link a person can click: web addresses only, so a record cannot hide a script. */
export function safeLink(url: string): string | undefined {
  try {
    const u = new URL(url.trim())
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : undefined
  } catch {
    return undefined
  }
}

/** The processes as an outline: the ones nothing opens at the top, and under each the processes its steps open. */
export function outline(files: ProcessFile[]): { index: number; depth: number }[] {
  const at = new Map(files.map((f, i) => [f.id, i]))
  const opened = new Set(files.flatMap((f) => f.nodes.map((n) => n.opens).filter((x): x is string => !!x && at.has(x) && x !== f.id)))
  const out: { index: number; depth: number }[] = []
  const seen = new Set<number>()
  const walk = (i: number, depth: number) => {
    if (seen.has(i)) return
    seen.add(i)
    out.push({ index: i, depth })
    for (const n of files[i].nodes) if (n.opens && at.has(n.opens)) walk(at.get(n.opens)!, depth + 1)
  }
  files.forEach((f, i) => { if (!opened.has(f.id)) walk(i, 0) })
  files.forEach((_, i) => walk(i, 0))
  return out
}
