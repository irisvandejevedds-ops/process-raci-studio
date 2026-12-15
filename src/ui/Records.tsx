// The Records tab: the documents of a process, who is responsible for each, where it is kept, and who may edit or read it.
import { useMemo, useState, type ReactNode } from 'react'
import { platformLabel, safeHref, shortAddress } from '../attachments'
import { csvText } from '../codecs/csv'
import type { ProcessFile, Role, WorkspaceFile } from '../types'
import { isRealChange, type ChangeKind } from '../diff'
import type { Changes } from '../useVersions'
import { RELATION_NAMES, recordRows, recordsTable, relations, searchRows, type RecordRow, type Viewer } from '../views'
import { Icon } from './icons'
import { ChangesBar, DiffMark } from './Versions'
import { copyText, download, plural, useKit } from './kit'
import { Avatar } from './People'

/** A list of role names, with the people who fill them as small round pictures. */
export function RoleChips({ roles, people }: { roles: { id: string; name: string }[]; people?: { id: string; name: string; icon?: string; color?: string }[] }) {
  if (!roles.length) return <span className="none">·</span>
  return (
    <span className="chips">
      {roles.map((r) => <span className="chip" key={r.id}>{r.name}</span>)}
      {!!people?.length && (
        <span className="chip-people" aria-label={`People: ${people.map((p) => p.name).join(', ')}`}>
          {people.slice(0, 4).map((p) => <span key={p.id} title={p.name}><Avatar person={p} size={18} /></span>)}
          {people.length > 4 && <span className="muted small" title={people.slice(4).map((p) => p.name).join(', ')}>+{people.length - 4}</span>}
        </span>
      )}
    </span>
  )
}

/** Where a record is kept: the platform, and the address as a link when a web page can open it. */
export function Places({ row, max = 2 }: { row: RecordRow; max?: number }) {
  const kit = useKit()
  if (!row.locations.length) return <span className="none" title="No address yet">·</span>
  return (
    <span className="places">
      {row.locations.slice(0, max).map((l) => {
        const href = safeHref(l.url)
        return (
          <span className="place" key={l.id}>
            <b>{platformLabel(l.platform)}</b>
            {href
              ? <a href={href} target="_blank" rel="noopener noreferrer" title={l.url}>{l.title || shortAddress(l.url)}</a>
              : <button className="link" title={`${l.url} (click to copy)`} onClick={async () => kit.toast((await copyText(l.url)) ? 'Address copied' : 'Copy was blocked. Select the address instead.', 'info')}>{l.title || shortAddress(l.url)}</button>}
          </span>
        )
      })}
      {row.locations.length > max && <span className="muted small" title={row.locations.slice(max).map((l) => l.title || l.url).join('\n')}>+{row.locations.length - max} more</span>}
    </span>
  )
}

/** The register as a table. With `process`, a column says which process each record belongs to. */
export function RecordsTable(props: {
  rows: RecordRow[]
  process?: { onOpen(row: RecordRow): void }
  /** Marks the roles of whoever is in view, to say how they relate to each record */
  mine?: (r: Role) => boolean
  selected?: string
  /** What happened to a record since the version being compared with, by row key */
  marks?: Map<string, ChangeKind>
  onPick(row: RecordRow): void
}) {
  const { rows, mine } = props
  return (
    <div className="scroll">
      <table className="records-table">
        <thead>
          <tr>
            <th scope="col" className="stub">Record</th>
            {props.process && <th scope="col">Process</th>}
            <th scope="col">Responsible</th>
            <th scope="col">Where kept</th>
            <th scope="col">Can edit</th>
            <th scope="col">Can read</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const rel = mine ? relations(r, mine) : []
            const mark = props.marks?.get(r.key)
            return (
              <tr key={r.key} className={`${r.step.id === props.selected ? 'sel' : ''}${mark ? ` diff-${mark}` : ''}`} data-record={r.key}>
                <th scope="row">
                  {mark === 'removed'
                    ? <span className="step-name ghosted"><span>{r.title}</span></span>
                    : (
                      <button className="step-name" onClick={() => props.onPick(r)} title={props.process ? 'Open this process' : 'Show this on the diagram'}>
                        <span>{r.title}</span>
                        {r.kind === 'link' && <small>on {r.step.label}</small>}
                      </button>
                    )}
                  {mark && <DiffMark kind={mark} />}
                  {rel.length > 0 && <span className="relations">{rel.map((x) => <span className={`tag rel-${x}`} key={x}>{RELATION_NAMES[x]}</span>)}</span>}
                </th>
                {props.process && <td><button className="link" onClick={() => props.process!.onOpen(r)}>{r.process.name}</button></td>}
                <td><RoleChips roles={r.responsible} people={r.people.responsible} /></td>
                <td><Places row={r} /></td>
                <td>{r.kind === 'link' ? <span className="none" title="Links have no edit list; open the step to name who may edit">·</span> : <RoleChips roles={r.editors} people={r.people.editors} />}</td>
                <td>{r.kind === 'link' ? <span className="none">·</span> : <RoleChips roles={r.readers} people={r.people.readers} />}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function Records(props: {
  file: ProcessFile
  ws: WorkspaceFile
  path?: string
  /** Who is in view, and which roles of this process that is. Undefined shows everyone. */
  viewer?: Viewer
  focusRoles?: string[]
  focusLabel?: string
  viewAs?: ReactNode
  /** What changed since another version: new and edited records are marked, and removed ones are listed */
  changes?: Changes
  selected?: string
  onPick(stepId: string): void
  onAddDocument(): void
  onClearViewer(): void
}) {
  const { file, ws, focusRoles } = props
  const [q, setQ] = useState('')
  const [links, setLinks] = useState(false)
  const [everything, setEverything] = useState(false)
  const kit = useKit()
  const all = useMemo(() => recordRows(file, ws, { links, path: props.path }), [file, ws, links, props.path])
  const mine = (r: Role) => !!focusRoles?.includes(r.id)
  const rows = useMemo(() => {
    const filtered = focusRoles && !everything ? all.filter((r) => relations(r, mine).length) : all
    return searchRows(filtered, q)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, q, focusRoles, everything])
  // records that were removed since the version being compared with, and a mark for each one that changed
  const diff = props.changes?.base ? props.changes : undefined
  const marks = useMemo(() => {
    const m = new Map<string, ChangeKind>()
    if (!diff) return m
    for (const r of all) {
      const c = diff.index.steps.get(r.step.id)
      if (c && isRealChange(c) && c.kind !== 'removed') m.set(r.key, c.kind)
    }
    return m
  }, [all, diff])
  const ghosts = useMemo(() => {
    if (!diff?.base || !diff.index.removedSteps.length) return []
    const gone = new Set(diff.index.removedSteps.map((r) => r.id))
    return searchRows(recordRows(diff.base.doc, ws, { links, path: props.path }).filter((r) => gone.has(r.step.id)), q)
  }, [diff, ws, links, props.path, q])
  const shown = useMemo(() => [...rows, ...ghosts], [rows, ghosts])
  const allMarks = useMemo(() => new Map([...marks, ...ghosts.map((g): [string, ChangeKind] => [g.key, 'removed'])]), [marks, ghosts])
  const documents = all.filter((r) => r.kind === 'document').length
  const table = () => csvText(recordsTable(rows, { process: false }))

  return (
    <div className="records" data-tone={props.changes?.tone}>
      {props.changes && <ChangesBar changes={props.changes} />}
      <div className="matrix-tools">
        <label className="search">
          <Icon name="search" size={15} />
          <input type="search" placeholder="Find a record, place or person" aria-label="Find a record, place or person" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {props.viewAs}
      </div>
      <div className="matrix-tools">
        <label className="check" title="Also list the web links and files kept on tasks and other steps">
          <input type="checkbox" checked={links} onChange={(e) => setLinks(e.target.checked)} /> Include links on other steps
        </label>
        <span className="spacer" />
        <button className="btn small" disabled={!rows.length} onClick={() => (download(`${(file.name ?? file.id).replace(/[^\w-]+/g, '-')}-records.csv`, table(), 'text/csv'), kit.toast('Records saved as a CSV file', 'success'))}>
          <Icon name="download" size={14} /> CSV
        </button>
        <button className="btn small" disabled={!rows.length} onClick={async () => kit.toast((await copyText(table())) ? 'Copied as CSV' : 'Copy was blocked. Download the file instead.', 'info')}>
          <Icon name="copy" size={14} /> Copy
        </button>
      </div>
      {focusRoles && (
        <p className="focus-note">
          {focusRoles.length
            ? <>Showing the records <b>{props.focusLabel}</b> {everything ? 'among all of them' : 'has something to do with'}.</>
            : <><b>{props.focusLabel}</b> takes no part in this process.</>}{' '}
          <label className="check"><input type="checkbox" checked={everything} onChange={(e) => setEverything(e.target.checked)} /> Every record</label>{' '}
          <button className="link" onClick={props.onClearViewer}>Show everyone</button>
        </p>
      )}
      {shown.length > 0 ? (
        <RecordsTable rows={shown} marks={allMarks} mine={focusRoles ? mine : undefined} selected={props.selected} onPick={(r) => props.onPick(r.step.id)} />
      ) : (
        <div className="empty">
          {documents === 0 && !links ? (
            <>
              <p><b>No records yet.</b></p>
              <p>A record is a document this process makes or uses. Add a Document step, then say where it is kept and who may edit or read it.</p>
              <button className="btn primary" onClick={props.onAddDocument}><Icon name="plus" size={16} /> Add a document</button>
            </>
          ) : (
            <p>{q ? 'No record matches.' : focusRoles?.length ? `${props.focusLabel} has nothing to do with any record here.` : 'Nothing to show.'}</p>
          )}
        </div>
      )}
      <p className="hint">{plural(rows.length, 'record')}{rows.length !== all.length ? ` of ${all.length}` : ''}. Responsible comes from the RACI; who may edit or read is set on each document. Names of people come from People and shared roles.</p>
    </div>
  )
}
