// All processes at once, through a role or a person: who does what, which records they use, and how the processes connect.
import { useEffect, useMemo, useState } from 'react'
import { crossLinks } from '../catalog'
import { csvText } from '../codecs/csv'
import type { Studio } from '../studio'
import type { Role, WorkspaceFile } from '../types'
import {
  RACI_ORDER, allRecordRows, connectionsTable, parseViewer, processRows, processesTable, reachOf, reachTable, recordsTable, relations, roleKey, roleOptions,
  searchRows, totalsByRole, totalsTable, viewerKeys, viewerName, viewerValue, type Reach, type Viewer,
} from '../views'
import { groupOfProcess } from '../views'
import { Icon } from './icons'
import { Dialog, copyText, download, plural, useKit } from './kit'
import { Avatar } from './People'
import { RecordsTable } from './Records'
import { LETTER_NAMES } from './Matrix'

type OverviewTab = 'who' | 'records' | 'processes'

const fileName = (s: string) => s.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'overview'

export function OverviewDialog(props: {
  s: Studio
  initial?: Viewer
  tab?: OverviewTab
  /** Open a process, and select a step in it when one is given */
  onOpen(path: string, stepId?: string): void
  onClose(): void
}) {
  const { s } = props
  const kit = useKit()
  const ws: WorkspaceFile = s.workspace
  const [tab, setTab] = useState<OverviewTab>(props.tab ?? 'who')
  const [viewer, setViewer] = useState<Viewer | undefined>(props.initial)
  const [q, setQ] = useState('')
  const [links, setLinks] = useState(false)
  const [everything, setEverything] = useState(false)

  useEffect(() => {
    void s.ensureCatalog()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const cat = s.catalog
  const ready = s.catalogReady
  const files = useMemo(() => [...cat.byId.values()].map((e) => e.file!), [cat])
  const options = useMemo(() => roleOptions(ws, files), [ws, files])
  const keys = useMemo(() => (viewer ? viewerKeys(ws, viewer) : undefined), [viewer, ws])
  const reach = useMemo(() => (viewer ? reachOf(cat, ws, viewer) : []), [viewer, cat, ws])
  const label = viewer ? viewerName(undefined, ws, viewer) : ''
  const mine = keys ? (r: Role) => keys.has(roleKey(ws, r)) : undefined

  const recordRowsAll = useMemo(() => allRecordRows(cat, ws, { links }), [cat, ws, links])
  const recordRowsShown = useMemo(() => {
    const filtered = mine && !everything ? recordRowsAll.filter((r) => relations(r, mine).length) : recordRowsAll
    return searchRows(filtered, q)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordRowsAll, keys, everything, q])

  const processList = useMemo(() => {
    const all = processRows(cat, ws)
    if (!viewer) return all
    const ids = new Set(reach.map((r) => r.process.id))
    return all.filter((p) => ids.has(p.id))
  }, [cat, ws, viewer, reach])

  const saveCsv = (name: string, rows: string[][]) => {
    download(`${fileName(name)}.csv`, csvText(rows), 'text/csv')
    kit.toast('Saved as a CSV file', 'success')
  }
  const copyCsv = async (rows: string[][]) => kit.toast((await copyText(csvText(rows))) ? 'Copied as CSV' : 'Copy was blocked. Download the file instead.', 'info')

  const select = (
    <label className="view-as">
      <span>View as</span>
      <select aria-label="View as" value={viewerValue(viewer)} onChange={(e) => setViewer(parseViewer(e.target.value))}>
        <option value="">Everyone</option>
        {options.length > 0 && (
          <optgroup label="Roles">
            {options.map((o) => <option key={o.key} value={`role:${o.key}`}>{o.name}{o.shared ? '' : ' (not shared)'}</option>)}
          </optgroup>
        )}
        {ws.people.length > 0 && (
          <optgroup label="People">
            {ws.people.map((p) => <option key={p.id} value={`person:${p.id}`}>{p.name}</option>)}
          </optgroup>
        )}
      </select>
    </label>
  )

  const problems = cat.entries.filter((e) => e.problem)
  const clashes = [...cat.duplicates]

  return (
    <Dialog title="All processes" size="large" className="overview" onClose={props.onClose} footer={<button className="btn primary" onClick={props.onClose}>Done</button>}>
      <div className="tabs overview-tabs" role="tablist" aria-label="All processes">
        {([['who', 'Who does what'], ['records', 'Records'], ['processes', 'Processes']] as const).map(([id, name]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}</button>
        ))}
      </div>
      <div className="overview-body">
        <div className="matrix-tools">
          {select}
          {tab === 'records' && (
            <>
              <label className="search">
                <Icon name="search" size={15} />
                <input type="search" placeholder="Find a record, place or person" aria-label="Find a record, place or person" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
              <label className="check"><input type="checkbox" checked={links} onChange={(e) => setLinks(e.target.checked)} /> Include links on other steps</label>
            </>
          )}
          <span className="spacer" />
          {viewer && <button className="btn small" onClick={() => setViewer(undefined)}>Show everyone</button>}
        </div>

        {!ready && <p className="hint" role="status">Reading the processes…</p>}
        {ready && !files.length && <div className="empty"><p><b>There are no processes to look at yet.</b></p><p>Make a process, and it appears here.</p></div>}

        {ready && files.length > 0 && tab === 'who' && (
          viewer ? <Who reach={reach} label={label} ws={ws} onOpen={props.onOpen} onCsv={() => saveCsv(`${label}-responsibilities`, reachTable(reach))} onCopy={() => void copyCsv(reachTable(reach))} />
            : <Totals s={s} onPick={(key) => setViewer({ kind: 'role', id: key })} onCsv={() => saveCsv('roles-across-processes', totalsTable(cat, ws))} onCopy={() => void copyCsv(totalsTable(cat, ws))} />
        )}

        {ready && files.length > 0 && tab === 'records' && (
          <div className="records">
            {viewer && (
              <p className="focus-note">
                Showing the records <b>{label}</b> {everything ? 'among all of them' : 'has something to do with'}.{' '}
                <label className="check"><input type="checkbox" checked={everything} onChange={(e) => setEverything(e.target.checked)} /> Every record</label>
              </p>
            )}
            <div className="matrix-tools">
              <span className="muted">{plural(recordRowsShown.length, 'record')}{recordRowsShown.length !== recordRowsAll.length ? ` of ${recordRowsAll.length}` : ''}</span>
              <span className="spacer" />
              <button className="btn small" disabled={!recordRowsShown.length} onClick={() => saveCsv(`${label || 'all'}-records`, recordsTable(recordRowsShown))}><Icon name="download" size={14} /> CSV</button>
              <button className="btn small" disabled={!recordRowsShown.length} onClick={() => void copyCsv(recordsTable(recordRowsShown))}><Icon name="copy" size={14} /> Copy</button>
            </div>
            {recordRowsShown.length > 0
              ? <RecordsTable rows={recordRowsShown} mine={mine} process={{ onOpen: (r) => r.process.path && props.onOpen(r.process.path, r.step.id) }} onPick={(r) => r.process.path && props.onOpen(r.process.path, r.step.id)} />
              : <div className="empty"><p>{q ? 'No record matches.' : recordRowsAll.length ? `${label} has nothing to do with any record.` : 'No process has a record yet. Add a Document step to one.'}</p></div>}
          </div>
        )}

        {ready && files.length > 0 && tab === 'processes' && (
          <div className="processes">
            <div className="matrix-tools">
              <span className="muted">{plural(processList.length, 'process', 'processes')}</span>
              <span className="spacer" />
              <button className="btn small" onClick={() => saveCsv('processes', processesTable(processList))}><Icon name="download" size={14} /> CSV</button>
              <button className="btn small" onClick={() => void copyCsv(processesTable(processList))}><Icon name="copy" size={14} /> Copy</button>
            </div>
            <div className="scroll">
              <table className="records-table processes-table">
                <thead>
                  <tr><th scope="col" className="stub">Process</th><th scope="col">Group</th><th scope="col">Steps</th><th scope="col">Roles</th><th scope="col">Documents</th><th scope="col">Links and files</th><th scope="col">Hand-offs out</th><th scope="col">Hand-offs in</th></tr>
                </thead>
                <tbody>
                  {processList.map((p) => (
                    <tr key={p.id}>
                      <th scope="row"><button className="step-name" onClick={() => props.onOpen(p.path)} title={`Open ${p.path}`}><span>{p.name}</span><small>{p.path}</small></button></th>
                      <td>{p.group || <span className="none">·</span>}</td>
                      <td>{p.steps}</td><td>{p.roles}</td><td>{p.documents}</td><td>{p.links}</td><td>{p.handoffsOut}</td><td>{p.handoffsIn}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Connections s={s} viewer={viewer} reach={reach} onOpen={props.onOpen} onCsv={() => saveCsv('links-between-processes', connectionsTable(cat))} />
          </div>
        )}

        {ready && (problems.length > 0 || clashes.length > 0) && (
          <div className="notice error" role="alert">
            {problems.length > 0 && <p><b>{plural(problems.length, 'file')} could not be read</b>, so {problems.length === 1 ? 'it is' : 'they are'} left out: {problems.map((e) => `${e.path} (${e.problem})`).join('; ')}</p>}
            {clashes.map(([id, list]) => <p key={id}>The process id “{id}” is used by {list.map((e) => e.path).join(' and ')}. Only the first is counted; give one of them another id.</p>)}
          </div>
        )}
      </div>
    </Dialog>
  )
}

/** Everyone: how often each role is R, A, C and I across all the processes. */
function Totals({ s, onPick, onCsv, onCopy }: { s: Studio; onPick(key: string): void; onCsv(): void; onCopy(): void }) {
  const ws = s.workspace
  const files = [...s.catalog.byId.values()].map((e) => e.file!)
  const totals = totalsByRole(s.catalog, ws)
  const options = roleOptions(ws, files)
  return (
    <div className="who">
      <div className="matrix-tools">
        <span className="muted">{plural(options.length, 'role')} in {plural(files.length, 'process', 'processes')}</span>
        <span className="spacer" />
        <button className="btn small" onClick={onCsv}><Icon name="download" size={14} /> CSV</button>
        <button className="btn small" onClick={onCopy}><Icon name="copy" size={14} /> Copy</button>
      </div>
      {options.length > 0 ? (
        <div className="scroll">
          <table className="records-table">
            <thead>
              <tr>
                <th scope="col" className="stub">Role</th>
                {RACI_ORDER.map((l) => <th scope="col" key={l} title={LETTER_NAMES[l]}><span className={`badge ${l}`}>{l}</span></th>)}
                <th scope="col">Processes</th>
                <th scope="col">People</th>
              </tr>
            </thead>
            <tbody>
              {options.map((o) => {
                const t = totals.get(o.key)
                const people = ws.people.filter((p) => p.roles.includes(o.key))
                return (
                  <tr key={o.key}>
                    <th scope="row"><button className="step-name" onClick={() => onPick(o.key)} title={`Look at everything ${o.name} takes part in`}><span>{o.name}</span>{!o.shared && <small>not a shared role</small>}</button></th>
                    {RACI_ORDER.map((l) => <td key={l}>{t?.[l] ? t[l] : <span className="none">·</span>}</td>)}
                    <td>{t?.processes ?? 0}</td>
                    <td>{people.length ? <span className="chip-people">{people.map((p) => <span key={p.id} title={p.name}><Avatar person={p} size={20} /></span>)}</span> : <span className="none">·</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : <div className="empty"><p>No process has any roles yet.</p></div>}
      <p className="hint">Each number counts the steps where the role is Responsible, Accountable, Consulted or Informed, in all processes. Choose a role to see its steps.</p>
    </div>
  )
}

/** One role or person: every process they take part in, and the steps. */
function Who({ reach, label, ws, onOpen, onCsv, onCopy }: { reach: Reach[]; label: string; ws: WorkspaceFile; onOpen(path: string, stepId?: string): void; onCsv(): void; onCopy(): void }) {
  const steps = reach.reduce((n, r) => n + r.steps.length, 0)
  return (
    <div className="who">
      <div className="matrix-tools">
        <span className="muted"><b>{label}</b> takes part in {plural(steps, 'step')} in {plural(reach.length, 'process', 'processes')}.</span>
        <span className="spacer" />
        <button className="btn small" disabled={!steps} onClick={onCsv}><Icon name="download" size={14} /> CSV</button>
        <button className="btn small" disabled={!steps} onClick={onCopy}><Icon name="copy" size={14} /> Copy</button>
      </div>
      {reach.map((r) => (
        <section className="who-process" key={r.process.id} aria-label={r.process.name ?? r.process.id}>
          <h3>
            <button className="link" onClick={() => onOpen(r.path)} title={`Open ${r.path}`}>{r.process.name ?? r.process.id}</button>
            {groupOfProcess(ws, r.process.id) && <small className="muted"> · {groupOfProcess(ws, r.process.id)}</small>}
          </h3>
          <table className="records-table">
            <thead><tr><th scope="col" className="stub">Step</th><th scope="col">Lane</th><th scope="col">Takes part as</th></tr></thead>
            <tbody>
              {r.steps.map((i) => (
                <tr key={i.step.id}>
                  <th scope="row"><button className="step-name" onClick={() => onOpen(r.path, i.step.id)} title="Open this step"><span>{i.step.label || i.step.id}</span><small>{i.step.type}</small></button></th>
                  <td>{r.process.lanes?.find((l) => l.id === i.step.lane)?.name ?? <span className="none">·</span>}</td>
                  <td>
                    <span className="letters-inline">
                      {i.letters.map((l) => <span className={`badge ${l}`} key={l} title={LETTER_NAMES[l]}>{l}</span>)}
                      {i.access && <span className="tag">{i.access === 'editors' ? 'Can edit' : 'Can read'}</span>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      {!reach.length && <div className="empty"><p><b>{label}</b> takes part in no process yet.</p></div>}
    </div>
  )
}

/** The links between processes: hand-offs and sub-processes, from where to where. */
function Connections({ s, viewer, reach, onOpen, onCsv }: { s: Studio; viewer?: Viewer; reach: Reach[]; onOpen(path: string, stepId?: string): void; onCsv(): void }) {
  const cat = s.catalog
  const ids = viewer ? new Set(reach.map((r) => r.process.id)) : undefined
  const all = crossLinks(cat).filter((l) => !ids || ids.has(l.from.process) || ids.has(l.to.process))
  const name = (id: string) => cat.byId.get(id)?.file?.name ?? id
  const stepName = (pid: string, sid?: string) => (sid ? cat.byId.get(pid)?.file?.nodes.find((n) => n.id === sid)?.label ?? sid : undefined)
  return (
    <div className="connections">
      <div className="matrix-tools">
        <h3>Links between processes</h3>
        <span className="spacer" />
        <button className="btn small" disabled={!all.length} onClick={onCsv}><Icon name="download" size={14} /> CSV</button>
      </div>
      {all.length > 0 ? (
        <div className="scroll">
          <table className="records-table">
            <thead><tr><th scope="col" className="stub">From</th><th scope="col">To</th><th scope="col">Kind</th><th scope="col">Handed over</th></tr></thead>
            <tbody>
              {all.map((l, i) => (
                <tr key={i} className={l.found ? '' : 'broken'}>
                  <th scope="row"><button className="step-name" onClick={() => { const e = cat.byId.get(l.from.process); if (e) onOpen(e.path, l.from.step) }}><span>{name(l.from.process)}</span><small>{stepName(l.from.process, l.from.step)}</small></button></th>
                  <td>{l.found
                    ? <button className="step-name" onClick={() => { const e = cat.byId.get(l.to.process); if (e) onOpen(e.path, l.to.step) }}><span>{name(l.to.process)}</span>{stepName(l.to.process, l.to.step) && <small>{stepName(l.to.process, l.to.step)}</small>}</button>
                    : <span className="problem">{l.to.process} is not in this workspace</span>}</td>
                  <td>{l.kind === 'handoff' ? 'Hand-off' : 'Sub-process'}</td>
                  <td>{l.label ?? <span className="none">·</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="hint">No process hands work to another yet. On an end step, choose “Hand off to…” to link it to the start of another process.</p>}
    </div>
  )
}
