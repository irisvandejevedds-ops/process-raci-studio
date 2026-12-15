// Record management: the register of every document block, and the pieces the step editor uses for one.
import { outline, recordsCsv, safeLink, type RecordRow } from '../records'
import { lettersFor } from '../model'
import type { ProcessFile } from '../types'
import { Icon } from './icons'
import { LETTER_ORDER } from './Matrix'

/** Pick any number of roles: each is a button that is pressed when chosen. */
export function RoleChips({ label, roles, value, onChange }: { label: string; roles: { id: string; name: string }[]; value: string[]; onChange(next: string[]): void }) {
  return (
    <div className="field">
      <span>{label}</span>
      {roles.length === 0 ? <p className="hint">There are no roles yet.</p> : (
        <div className="chips" role="group" aria-label={label}>
          {roles.map((r) => {
            const on = value.includes(r.id)
            return <button key={r.id} type="button" className="chip" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== r.id) : [...value, r.id])}>{r.name}</button>
          })}
        </div>
      )}
    </div>
  )
}

export function LinkText({ url }: { url: string }) {
  const href = safeLink(url)
  if (!url) return <span className="muted">none</span>
  return href ? <a href={href} target="_blank" rel="noopener noreferrer">{url.replace(/^https?:\/\//, '')}</a> : <span>{url}</span>
}

export function RecordsTable({ rows, onOpen, picked, counts }: { rows: RecordRow[]; onOpen?(row: RecordRow): void; picked?: { process: string; step: string }; counts?: Map<string, number> }) {
  return (
    <div className="table-scroll">
    <table className="records">
      <thead><tr><th>Document</th><th>Process</th><th>Responsible</th><th>Readers</th><th>Editors</th><th>Description</th><th>Link</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.process}:${r.step}`} className={picked && picked.process === r.process && picked.step === r.step ? 'picked' : undefined} tabIndex={onOpen ? 0 : undefined} onClick={onOpen ? () => onOpen(r) : undefined} onKeyDown={onOpen ? (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) (e.preventDefault(), onOpen(r)) } : undefined}>
            <td className="doc-name">{onOpen ? <button className="link" onClick={(e) => (e.stopPropagation(), onOpen(r))}>{r.name}</button> : r.name}{!!counts?.get(`${r.process}:${r.step}`) && <i className="count bad" title="Open comments on this record">{counts.get(`${r.process}:${r.step}`)}</i>}</td>
            <td>{r.processName}</td>
            <td>{r.responsible.join(', ') || <span className="muted">no one</span>}</td>
            <td>{r.readers.join(', ')}</td>
            <td>{r.editors.join(', ')}</td>
            <td>{r.description}</td>
            <td><LinkText url={r.link} /></td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  )
}

export function RecordsPanel({ rows, loading, onOpen }: { rows: RecordRow[]; loading: boolean; onOpen(row: RecordRow): void }) {
  const save = () => {
    const url = URL.createObjectURL(new Blob([recordsCsv(rows)], { type: 'text/csv' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: 'document-register.csv' })
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div className="editor" aria-label="Document register">
      <p className="hint">Every document block in every process. Add one with the Document type, then say who looks after it and where it lives.</p>
      {rows.length === 0 ? <p>{loading ? 'Reading the processes…' : 'No document blocks yet.'}</p> : <RecordsTable rows={rows} onOpen={onOpen} />}
      <div className="row-actions">
        <button className="btn small" disabled={!rows.length} onClick={save}><Icon name="download" size={14} /> Export as CSV</button>
      </div>
    </div>
  )
}

/** Who is Responsible, Accountable, Consulted and Informed on each step, read only. A click picks the step. */
export function RaciTable({ file, picked, counts, onPick }: { file: ProcessFile; picked?: string; counts?: Map<string, number>; onPick(id: string): void }) {
  const steps = file.nodes.filter((n) => n.type !== 'start' && n.type !== 'end' && n.type !== 'document')
  if (!file.roles.length || !steps.length) return <p className="hint">This process has no roles or steps to show yet.</p>
  return (
    <div className="table-scroll">
      <table className="records raci-table">
        <thead><tr><th>Step</th>{file.roles.map((r) => <th key={r.id} className="role-col" title={r.name}>{r.name}</th>)}</tr></thead>
        <tbody>
          {steps.map((s) => (
            <tr key={s.id} className={s.id === picked ? 'picked' : undefined} onClick={() => onPick(s.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') (e.preventDefault(), onPick(s.id)) }}>
              <td className="doc-name">{s.label || s.id}{!!counts?.get(s.id) && <i className="count bad" title="Open comments on this RACI">{counts.get(s.id)}</i>}</td>
              {file.roles.map((r) => <td key={r.id} className="letters-cell">{LETTER_ORDER.filter((l) => lettersFor(s, r.id).includes(l)).join(' ')}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The processes as an outline by what opens what, above the file list. Shown only when some step opens another process. */
export function ProcessOutline({ procs, current, onOpen }: { procs: { path: string; file: ProcessFile }[]; current?: string; onOpen(path: string): void }) {
  const tree = outline(procs.map((p) => p.file))
  if (!tree.some((t) => t.depth > 0)) return null
  return (
    <nav className="process-outline" aria-label="Linked processes">
      <b>Linked processes</b>
      {tree.map(({ index, depth }) => {
        const p = procs[index]
        return <button key={p.path} className={`nav-item${p.path === current ? ' current' : ''}`} style={{ paddingLeft: 10 + depth * 16 }} aria-current={p.path === current ? 'page' : undefined} onClick={() => onOpen(p.path)}><span>{p.file.name ?? p.file.id}</span></button>
      })}
    </nav>
  )
}
