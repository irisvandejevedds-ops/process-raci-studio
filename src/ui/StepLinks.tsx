// What a step points at: files and web addresses kept with it, and who may edit or read a document.
import { useEffect, useState } from 'react'
import { PLATFORMS, detectPlatform, platformLabel, platformOf, safeHref } from '../attachments'
import { crossLinks, handoffTargets, type Catalog } from '../catalog'
import { accessOf, addAttachment, addHandoff, moveAttachment, removeAttachment, removeHandoff, setAccess, setSubprocess, updateAttachment, updateHandoff, type ProcessFile, type Step } from '../model'
import { Icon } from './icons'
import { copyText, useKit } from './kit'

type Change = (f: (s: Step) => Step, key?: string) => void

/** Web addresses and storage paths on any step, so the documents a step needs are one click away. */
export function FilesEditor({ step, change }: { step: Step; change: Change }) {
  const kit = useKit()
  const [draft, setDraft] = useState('')
  const list = step.attachments ?? []
  const add = () => {
    if (!draft.trim()) return
    change((s) => addAttachment(s, { url: draft }))
    setDraft('')
  }
  return (
    <fieldset className="files">
      <legend>Files and web links</legend>
      {list.length === 0 && <p className="hint">Keep the documents this step needs next to it: a web address, or a path on a shared drive.</p>}
      {list.length > 0 && (
        <ul className="attach-list" aria-label="Files and web links">
          {list.map((a, i) => {
            const href = safeHref(a.url)
            const auto = detectPlatform(a.url)
            return (
              <li className="attach" key={a.id}>
                <div className="attach-top">
                  <input aria-label={`Title of ${a.title}`} value={a.title} placeholder="Title" onChange={(e) => change((s) => updateAttachment(s, a.id, { title: e.target.value }), `att:${a.id}:title`)} />
                  <button className="icon-btn small" aria-label={`Move ${a.title} up`} disabled={i === 0} onClick={() => change((s) => moveAttachment(s, a.id, -1))}><Icon name="chevronUp" size={14} /></button>
                  <button className="icon-btn small" aria-label={`Move ${a.title} down`} disabled={i === list.length - 1} onClick={() => change((s) => moveAttachment(s, a.id, 1))}><Icon name="chevronDown" size={14} /></button>
                  <button className="icon-btn small danger" aria-label={`Remove ${a.title}`} onClick={() => change((s) => removeAttachment(s, a.id))}><Icon name="close" size={14} /></button>
                </div>
                <input aria-label={`Address of ${a.title}`} className="mono" value={a.url} placeholder="https://… or \\server\share\file" onChange={(e) => change((s) => updateAttachment(s, a.id, { url: e.target.value }), `att:${a.id}:url`)} />
                <div className="attach-bottom">
                  <select aria-label={`Where ${a.title} is kept`} value={a.platform ?? ''} onChange={(e) => change((s) => updateAttachment(s, a.id, { platform: e.target.value || undefined }))}>
                    <option value="">Detected: {platformLabel(auto)}</option>
                    {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                  {href
                    ? <a className="btn small" href={href} target="_blank" rel="noopener noreferrer" aria-label={`Open ${a.title}`}><Icon name="external" size={14} /> Open</a>
                    : <span className="muted small" title="Browsers do not open file paths from a web page. Copy it and paste it into your file manager.">Copy only</span>}
                  <button className="btn small" aria-label={`Copy the address of ${a.title}`} onClick={async () => kit.toast((await copyText(a.url)) ? 'Address copied' : 'Copy was blocked. Select the address instead.', 'info')}><Icon name="copy" size={14} /> Copy</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <div className="field-row">
        <input aria-label="Add a web address or path" placeholder="Paste a web address or a path" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button className="icon-btn small" aria-label="Add this address" disabled={!draft.trim()} onClick={add}><Icon name="plus" size={14} /></button>
      </div>
    </fieldset>
  )
}

/** Who may change a document and who may only read it. Responsible is the R under Who is involved. */
export function AccessEditor({ file, step, change }: { file: ProcessFile; step: Step; change: Change }) {
  return (
    <fieldset className="access">
      <legend>Who can use this document</legend>
      {file.roles.length === 0 && <p className="hint">There are no roles yet.</p>}
      {file.roles.map((r) => {
        const level = accessOf(step, r.id)
        return (
          <div className="raci-row" key={r.id}>
            <span className="role-name">{r.name}</span>
            <span className="letters" role="group" aria-label={`${r.name} access`}>
              <button className="toggle access-edit" aria-pressed={level === 'editors'} aria-label={`${r.name} can edit`} title="Can edit" onClick={() => change((s) => setAccess(s, r.id, level === 'editors' ? 'none' : 'editors'), `access:${r.id}`)}>Edit</button>
              <button className="toggle access-read" aria-pressed={level === 'readers'} aria-label={`${r.name} can only read`} title="Can only read" onClick={() => change((s) => setAccess(s, r.id, level === 'readers' ? 'none' : 'readers'), `access:${r.id}`)}>Read</button>
            </span>
          </div>
        )
      })}
      <p className="hint">The Responsible role is the <b>R</b> under “Who is involved”. Edit also means read.</p>
    </fieldset>
  )
}

/** The place a record is kept, for lists: the first address, with its platform. */
export function whereKept(step: Step): { title: string; url: string; platform: string } | undefined {
  const a = step.attachments?.[0]
  return a ? { title: a.title, url: a.url, platform: platformOf(a) } : undefined
}

// ---- other processes ----

/** What the editor needs to know about the other processes. */
export interface CatalogApi {
  catalog: Catalog
  ready: boolean
  ensure(): Promise<void>
  /** Opens another process in the editor */
  open(path: string): void
}

const typeWord = (t: string) => (t === 'start' ? 'Start' : t === 'document' ? 'Document' : t === 'end' ? 'End' : t === 'process' ? 'Process' : t === 'decision' ? 'Decision' : 'Step')

function useCatalog(api: CatalogApi) {
  useEffect(() => {
    void api.ensure()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/** For a Process step: which process it stands for. */
export function SubprocessEditor({ file, step, api, change }: { file: ProcessFile; step: Step; api: CatalogApi; change: Change }) {
  useCatalog(api)
  const ref = step.subprocess
  const current = ref ? api.catalog.byId.get(ref.process) : undefined
  const others = [...api.catalog.byId.values()].filter((e) => e.file!.id !== file.id)
  const missing = !!ref && api.ready && !current && ref.process !== file.id
  return (
    <fieldset className="subprocess">
      <legend>The process this step stands for</legend>
      <label className="field">
        <span>Process</span>
        <select id="f-subprocess" value={ref?.process ?? ''} onChange={(e) => {
          const entry = api.catalog.byId.get(e.target.value)
          change((s) => {
            const next = setSubprocess(s, entry ? { process: entry.file!.id, path: entry.path } : undefined)
            // a step still carrying the name it was given when it was added takes the name of the process
            return entry && (!s.label.trim() || s.label === 'Process' || s.label === 'New step') ? { ...next, label: entry.file!.name ?? entry.file!.id } : next
          })
        }}>
          <option value="">{api.ready ? 'Choose a process…' : 'Reading the other processes…'}</option>
          {ref && !current && <option value={ref.process}>{ref.process} (not found)</option>}
          {others.map((e) => <option key={e.path} value={e.file!.id}>{e.file!.name ?? e.file!.id}</option>)}
        </select>
      </label>
      {ref && ref.process === file.id && <p className="problem">A process cannot stand for itself.</p>}
      {missing && <p className="problem">“{ref!.process}” is not in this workspace any more. Choose another process, or restore the file.</p>}
      {current && <button className="btn small" onClick={() => api.open(current.path)}><Icon name="external" size={14} /> Open {current.file!.name ?? current.file!.id}</button>}
      {api.ready && !others.length && !ref && <p className="hint">There are no other processes in this workspace yet.</p>}
    </fieldset>
  )
}

/** Hand-offs from this step to another process, and the hand-offs that arrive here. */
export function HandoffsEditor({ file, step, api, change }: { file: ProcessFile; step: Step; api: CatalogApi; change: Change }) {
  useCatalog(api)
  const list = step.handoffs ?? []
  const targets = api.ready ? handoffTargets(api.catalog, step, file.id) : []
  const incoming = api.ready ? crossLinks(api.catalog).filter((l) => l.kind === 'handoff' && l.to.process === file.id && l.to.step === step.id) : []
  const canSend = step.type !== 'start'
  if (!canSend && !incoming.length) return null
  const where = (h: { process: string; step?: string }) => {
    const e = api.catalog.byId.get(h.process)
    const t = e?.file?.nodes.find((n) => n.id === h.step)
    return { entry: e, step: t }
  }
  const groups = new Map<string, typeof targets>()
  for (const t of targets) if (!list.some((h) => h.process === t.file.id && h.step === t.step.id)) groups.set(t.entry.path, [...(groups.get(t.entry.path) ?? []), t])
  return (
    <fieldset className="handoffs">
      <legend>Hand-offs to other processes</legend>
      {canSend && list.length === 0 && <p className="hint">{step.type === 'end' ? 'Where does the work go when this process ends? Choose the start of another process, or a document in it.' : 'Link this step to a document in another process.'}</p>}
      {list.map((h) => {
        const w = where(h)
        const label = w.entry ? `${w.entry.file!.name ?? w.entry.file!.id}${w.step ? ` · ${w.step.label || w.step.id}` : ''}` : `${h.process}${h.step ? ` · ${h.step}` : ''}`
        return (
          <div className="handoff" key={h.id}>
            <div className="handoff-top">
              <Icon name="chevronRight" size={14} />
              <span className="handoff-to" title={label}>{label}</span>
              {w.entry && <button className="icon-btn small" aria-label={`Open ${w.entry.file!.name ?? w.entry.file!.id}`} title="Open that process" onClick={() => api.open(w.entry!.path)}><Icon name="external" size={14} /></button>}
              <button className="icon-btn small danger" aria-label={`Remove the hand-off to ${label}`} onClick={() => change((s) => removeHandoff(s, h.id))}><Icon name="close" size={14} /></button>
            </div>
            {api.ready && !w.entry && <p className="problem small">That process is not in this workspace.</p>}
            {w.entry && !w.step && <p className="problem small">That step is not in the process any more.</p>}
            <input aria-label={`Label for the hand-off to ${label}`} placeholder="What is handed over? (optional)" value={h.label ?? ''} onChange={(e) => change((s) => updateHandoff(s, h.id, { label: e.target.value }), `handoff:${h.id}:label`)} />
          </div>
        )
      })}
      {canSend && (
        <select aria-label="Hand off to another process" value="" disabled={!api.ready || groups.size === 0} onChange={(e) => {
          const [path, id] = e.target.value.split('\u0000')
          const t = targets.find((x) => x.entry.path === path && x.step.id === id)
          if (t) change((s) => addHandoff(s, { process: t.file.id, step: t.step.id, path: t.entry.path }))
        }}>
          <option value="">{!api.ready ? 'Reading the other processes…' : groups.size ? 'Hand off to…' : 'No start or document to hand off to'}</option>
          {[...groups].map(([path, items]) => (
            <optgroup key={path} label={items[0].file.name ?? items[0].file.id}>
              {items.map((t) => <option key={t.step.id} value={`${path}\u0000${t.step.id}`}>{typeWord(t.step.type)}: {t.step.label || t.step.id}</option>)}
            </optgroup>
          ))}
        </select>
      )}
      {incoming.length > 0 && (
        <div className="incoming-handoffs">
          <b>Received from</b>
          <ul>
            {incoming.map((l, i) => {
              const from = api.catalog.byId.get(l.from.process)
              const s = from?.file?.nodes.find((n) => n.id === l.from.step)
              return (
                <li key={i}>
                  <button className="link" onClick={() => from && api.open(from.path)}>{from?.file?.name ?? l.from.process}</button>
                  <span className="muted"> · {s?.label || l.from.step}{l.label ? ` · ${l.label}` : ''}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </fieldset>
  )
}
