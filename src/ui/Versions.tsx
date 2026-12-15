// The Versions tab: which version this is, Publish, and the change log with a note on any line.
// Also the small marks the diagram, the matrix and the records table use to show what changed.
import { useEffect, useRef, useState } from 'react'
import { lineText, type ChangeLine, type LogEntry } from '../changelog'
import { summarizeDiff } from '../diff'
import type { ChangeKind } from '../diff'
import type { Changes, VersionsApi } from '../useVersions'
import type { NoteScope } from '../versions'
import { Icon } from './icons'
import { plural } from './kit'

const KIND_WORD: Record<ChangeKind, string> = { added: 'New', changed: 'Edited', removed: 'Removed' }

/** A word, not only a colour, says what happened. */
export function DiffMark({ kind }: { kind: ChangeKind }) {
  return <span className={`diff-tag diff-${kind}`}>{KIND_WORD[kind]}</span>
}

const dateOf = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** The strip that says changes are being shown: since which version, how much, and whether they are published. */
export function ChangesBar({ changes, onHide, className }: { changes: Changes; onHide?: () => void; className?: string }) {
  const published = changes.tone === 'published'
  return (
    <div className={`changes-bar ${changes.tone}${className ? ` ${className}` : ''}`} role="status">
      <Icon name="diff" size={14} />
      <span>
        {changes.base
          ? <>Changes since <b>v{changes.base.n}</b>: {summarizeDiff(changes.diff).toLowerCase()}. </>
          : <>Nothing has been published yet, so there is nothing to compare with. </>}
        <b>{published ? 'Published' : 'Work in progress'}</b>
      </span>
      {onHide && <button className="icon-btn small" aria-label="Hide the changes" onClick={onHide}><Icon name="close" size={14} /></button>}
    </div>
  )
}

/** A note on one line: shown as a quotation, with room to write or change it. */
function NoteField({ label, note, onSave }: { label: string; note?: string; onSave(text: string): Promise<boolean> }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(note ?? '')
  const [saving, setSaving] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (editing) box.current?.focus()
  }, [editing])
  const open = () => (setText(note ?? ''), setEditing(true))
  const save = async () => {
    setSaving(true)
    const ok = await onSave(text)
    setSaving(false)
    if (ok) setEditing(false)
  }
  if (editing) {
    return (
      <div className="note-edit">
        <textarea
          ref={box}
          rows={2}
          aria-label={`Note on ${label}`}
          value={text}
          placeholder="Why was this changed? Who agreed?"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') (e.stopPropagation(), setEditing(false))
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (e.preventDefault(), void save())
          }}
        />
        <span className="note-actions">
          <button className="btn small primary" disabled={saving} onClick={() => void save()}>Save note</button>
          <button className="btn small" disabled={saving} onClick={() => setEditing(false)}>Cancel</button>
          {note && <button className="btn small" disabled={saving} onClick={async () => { setSaving(true); const ok = await onSave(''); setSaving(false); if (ok) setEditing(false) }}>Remove</button>}
        </span>
      </div>
    )
  }
  return note
    ? (
      <blockquote className="note">
        <span>{note}</span>
        <button className="link" aria-label={`Change the note on ${label}`} onClick={open}>Edit</button>
      </blockquote>
    )
    : <button className="link note-add" aria-label={`Add a note to ${label}`} onClick={open}><Icon name="edit" size={12} /> Add note</button>
}

function Line({ line, scope, note, onNote, onPick }: { line: ChangeLine; scope: NoteScope; note?: string; onNote(scope: NoteScope, key: string, text: string): Promise<boolean>; onPick(line: ChangeLine): void }) {
  const pickable = line.target.kind === 'step' && line.kind !== 'removed'
  return (
    <li className={`line diff-${line.kind}`} data-line={line.key}>
      <div className="line-text">
        <DiffMark kind={line.kind} />
        {pickable ? <button className="link subject" onClick={() => onPick(line)}>{line.subject}</button> : <b className="subject">{line.subject}</b>}
        <span>: {line.what}</span>
        {(line.from !== undefined || line.to !== undefined) && <span className="from-to"> ({line.from ?? 'empty'} → {line.to ?? 'empty'})</span>}
      </div>
      <NoteField label={lineText(line)} note={note} onSave={(text) => onNote(scope, line.key, text)} />
    </li>
  )
}

function Entry({ entry, open, compared, v, onCompare, onRestore, onPick }: {
  entry: LogEntry
  open: boolean
  compared: boolean
  v: VersionsApi
  onCompare(n: number | undefined): void
  onRestore(n: number): void
  onPick(line: ChangeLine): void
}) {
  const draft = entry.scope === 'draft'
  const wip = draft || !!entry.branchOnly
  const n = entry.scope === 'draft' ? undefined : entry.scope
  return (
    <li className={`log-entry ${wip ? 'wip' : 'published'}`} data-version={draft ? 'draft' : n}>
      <details open={open}>
        <summary>
          <span className="ver-chip small"><span className="dot" />{entry.label}</span>
          {entry.at && <time dateTime={entry.at}>{dateOf(entry.at)}</time>}
          {entry.branchOnly && <span className="muted small">on this branch only</span>}
          <span className="summary">{entry.summary || (entry.earlierNotKept ? '' : 'No changes')}</span>
        </summary>
        <div className="log-body">
          {n !== undefined && (
            <div className="pub-note">
              <span className="muted small">What this version was for</span>
              <NoteField label={`version ${n}`} note={entry.note} onSave={(text) => v.setPublishNote(n, text)} />
            </div>
          )}
          {entry.earlierNotKept && <p className="hint">The version before this one is not kept here, so what changed in it cannot be listed.</p>}
          {entry.moved > 0 && <p className="hint">{plural(entry.moved, 'step')} moved on the diagram.</p>}
          {entry.lines.length > 0 && (
            <ul className="lines">
              {entry.lines.map((l) => <Line key={l.key} line={l} scope={entry.scope} note={entry.notes[l.key]} onNote={v.setNote} onPick={onPick} />)}
            </ul>
          )}
          {entry.lines.length === 0 && !entry.earlierNotKept && !entry.moved && <p className="hint">Nothing changed in this version.</p>}
          {entry.orphans.length > 0 && (
            <div className="orphans">
              <p className="hint">Notes on changes that are no longer in this version:</p>
              <ul>
                {entry.orphans.map(([key, text]) => (
                  <li key={key}><span>{text}</span> <button className="link" aria-label={`Remove the note ${text}`} onClick={() => void v.setNote(entry.scope, key, '')}>Remove</button></li>
                ))}
              </ul>
            </div>
          )}
          <div className="log-actions">
            <button className="btn small" aria-pressed={compared} onClick={() => onCompare(n === undefined ? undefined : n)} title={draft ? 'Show what changed since the last version' : `Show what changed between version ${n} and the process as it is now`}>
              <Icon name="diff" size={14} /> {draft ? 'Show these changes' : 'Compare with now'}
            </button>
            {n !== undefined && <button className="btn small" onClick={() => onRestore(n)} title="Make the process look as it did in this version. You can undo it, and publish it as a new version.">Use as the draft</button>}
          </div>
        </div>
      </details>
    </li>
  )
}

export function VersionsPanel(props: {
  v: VersionsApi
  showChanges: boolean
  onShowChanges(on: boolean): void
  compareN?: number
  onCompare(n: number | undefined): void
  onRestore(n: number): void
  onPick(stepId: string): void
  dirty: boolean
  readOnly: boolean
  storeLabel?: string
}) {
  const { v } = props
  const st = v.status
  const wip = st.state === 'draft'
  const base = v.history.versions
  return (
    <div className="versions" data-tone={wip ? 'wip' : 'published'}>
      <div className="ver-head">
        <span className={`ver-chip ${wip ? 'wip' : 'published'}`} data-testid="version-label"><span className="dot" />{v.ready ? st.label : 'Reading…'}</span>
        <p className="ver-state">
          {wip
            ? st.published ? <>Changes since <b>v{st.published.n}</b>{props.dirty ? ', some not saved yet' : ''}. Not published.</> : <>Nothing has been published yet.</>
            : <>Published{st.published ? ` ${dateOf(st.published.at)}` : ''}.</>}
        </p>
        <button className="btn primary" disabled={!v.canPublish || !v.ready || v.busy || (!wip && !props.dirty)} onClick={() => void v.publish()} title={wip ? 'Save the process and record it as the next version' : 'Nothing has changed since the last version'}>
          <Icon name="check" size={16} /> Publish v{st.state === 'draft' ? st.number : st.number + 1}…
        </button>
      </div>

      {v.branch && (
        <p className="ver-note">
          You are on the branch <b>{v.branch}</b>, not the main one. A version counts as published once the branch is merged, so its changes stay red until then.{' '}
          {v.links.merge && <a href={v.links.merge} target="_blank" rel="noopener noreferrer">Compare and merge on GitHub</a>}
        </p>
      )}
      {v.keeps !== undefined && (
        <p className="ver-note">This browser keeps the newest {v.keeps} versions, enough to see what changed since the one before. Keep the files in a folder on this computer or in a GitHub repository to keep every version{props.storeLabel ? ` (now: ${props.storeLabel})` : ''}.</p>
      )}
      {v.problem && <p className="ver-note problem">{v.problem}</p>}
      {props.readOnly && <p className="ver-note problem">Read only: the token cannot write, so versions cannot be published.</p>}

      <div className="ver-compare">
        <label className="check">
          <input type="checkbox" checked={props.showChanges} onChange={(e) => props.onShowChanges(e.target.checked)} /> Show changes on the diagram, the RACI table and the records
        </label>
        {base.length > 1 && (
          <label className="compare-with">
            <span>Compare with</span>
            <select aria-label="Compare with" value={props.compareN ?? ''} onChange={(e) => (props.onCompare(e.target.value ? Number(e.target.value) : undefined), props.onShowChanges(true))}>
              <option value="">The version before</option>
              {[...base].reverse().map((x) => <option key={x.n} value={x.n}>Version {x.n}</option>)}
            </select>
          </label>
        )}
      </div>

      <h2>Change log</h2>
      {!v.ready && <p className="hint">Reading the version history…</p>}
      {v.ready && v.log.length === 0 && <p className="hint">Nothing is in the log yet. Publish the first version when the process is ready.</p>}
      <ol className="log">
        {v.log.map((e, i) => (
          <Entry
            key={String(e.scope)}
            entry={e}
            open={i === 0}
            compared={props.showChanges && (e.scope === 'draft' ? props.compareN === undefined : props.compareN === e.scope)}
            v={v}
            onCompare={(n) => (props.onCompare(n), props.onShowChanges(true))}
            onRestore={props.onRestore}
            onPick={(l) => l.target.id && props.onPick(l.target.id)}
          />
        ))}
      </ol>
      {v.links.commits && <p className="hint"><a href={v.links.commits} target="_blank" rel="noopener noreferrer">Every commit of this file on GitHub</a></p>}
      <p className="hint">A version is a full copy of the process, kept in <code>.raci-history.json</code> beside it. Notes are kept with it, on the line they are about.</p>
    </div>
  )
}
