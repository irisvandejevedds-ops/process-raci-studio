// People and shared roles: the workspace's list of who fills which role, with contact details and an icon.
import { useEffect, useMemo, useState } from 'react'
import { LANE_COLORS } from '../palette'
import type { Person, ProcessFile, WorkspaceFile } from '../types'
import {
  MAX_ICON_CHARS, addPerson, addWorkspaceRole, adoptRoles, deletePerson, deleteWorkspaceRole, importRoles, initials,
  moveWorkspaceRole, peopleForRole, updatePerson, updateWorkspaceRole, validIcon,
} from '../workspace'
import { Icon } from './icons'
import { Dialog, useKit } from './kit'

type EditWs = (fn: (w: WorkspaceFile) => WorkspaceFile) => void

/** A person's icon: the picture or characters they chose, or their initials on a colour. */
export function Avatar({ person, size = 28 }: { person: Pick<Person, 'name' | 'icon' | 'color'>; size?: number }) {
  const picture = person.icon?.startsWith('data:image/')
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.42), background: picture ? 'var(--panel)' : person.color || 'var(--accent)' }} role="img" aria-label={person.name}>
      {picture ? <img src={person.icon} alt="" width={size} height={size} /> : person.icon || initials(person.name)}
    </span>
  )
}

/** A picture file shrunk to a small square, as a data: URL that fits in the file. */
async function pictureFromFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    for (const side of [96, 64, 40]) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = side
      const ctx = canvas.getContext('2d')!
      const crop = Math.min(img.naturalWidth, img.naturalHeight)
      ctx.drawImage(img, (img.naturalWidth - crop) / 2, (img.naturalHeight - crop) / 2, crop, crop, 0, 0, side, side)
      const out = canvas.toDataURL('image/jpeg', 0.82)
      if (out.length <= MAX_ICON_CHARS) return out
    }
    throw new Error('That picture is too detailed to keep in the file. Try a simpler one.')
  } finally {
    URL.revokeObjectURL(url)
  }
}

export interface PeopleDialogProps {
  workspace: WorkspaceFile
  /** The open process, so its roles can be shared with the workspace */
  file?: ProcessFile
  onEditProcess?: (fn: (f: ProcessFile) => ProcessFile) => void
  onEdit: EditWs
  onSave(): void
  dirty: boolean
  saving: boolean
  autosave: boolean
  storeLabel: string
  error?: string
  broken: boolean
  tab?: 'people' | 'roles'
  onClose(): void
}

export function PeopleDialog(props: PeopleDialogProps) {
  const [tab, setTab] = useState<'people' | 'roles'>(props.tab ?? 'people')
  const { workspace: ws } = props
  return (
    <Dialog
      title="People and shared roles"
      size="large"
      onClose={props.onClose}
      footer={
        <>
          <span className="grow hint" role="status">
            {props.broken ? 'Read only' : props.saving ? 'Saving…' : props.dirty ? (props.autosave ? 'Saving soon…' : 'Not saved yet') : 'Saved'}
          </span>
          {!props.autosave && !props.broken && <button className="btn" disabled={!props.dirty || props.saving} onClick={props.onSave}>Save to {props.storeLabel}</button>}
          <button className="btn primary" onClick={props.onClose}>Done</button>
        </>
      }
    >
      {props.broken && <p className="notice problem">The workspace file in {props.storeLabel} could not be read, so nothing here can be changed: {props.error}</p>}
      {!props.broken && props.error && <p className="notice problem">{props.error}</p>}
      <div className="tabs" role="tablist" aria-label="People and shared roles">
        <button role="tab" aria-selected={tab === 'people'} onClick={() => setTab('people')}>People <span className="count">{ws.people.length}</span></button>
        <button role="tab" aria-selected={tab === 'roles'} onClick={() => setTab('roles')}>Shared roles <span className="count">{ws.roles.length}</span></button>
      </div>
      {tab === 'people' ? <People {...props} goRoles={() => setTab('roles')} /> : <SharedRoles {...props} />}
    </Dialog>
  )
}

function People({ workspace: ws, onEdit, broken, goRoles }: PeopleDialogProps & { goRoles(): void }) {
  const kit = useKit()
  const [sel, setSel] = useState<string | undefined>(ws.people[0]?.id)
  const person = ws.people.find((p) => p.id === sel)
  useEffect(() => {
    if (!person && ws.people.length) setSel(ws.people[0].id)
  }, [person, ws.people])
  const add = () => {
    const made = addPerson(ws, { name: 'New person' })
    onEdit(() => made.ws)
    setSel(made.id)
    setTimeout(() => document.getElementById('f-person-name')?.focus(), 0)
  }
  const remove = async (p: Person) => {
    const a = await kit.confirm({
      title: `Remove ${p.name}?`,
      body: <p>They are taken off the list. Processes and their roles are not changed.</p>,
      actions: [{ label: 'Remove', value: 'ok', danger: true }, { label: 'Keep', value: 'cancel', primary: true }],
    })
    if (a === 'ok') onEdit((w) => deletePerson(w, p.id))
  }
  return (
    <div className="people">
      <div className="people-list">
        <ul className="setup-list" aria-label="People">
          {ws.people.map((p) => (
            <li key={p.id}>
              <button className={`person-pick ${p.id === sel ? 'on' : ''}`} aria-pressed={p.id === sel} onClick={() => setSel(p.id)}>
                <Avatar person={p} />
                <span className="person-name">{p.name}</span>
                <span className="hint">{p.roles.length ? ws.roles.filter((r) => p.roles.includes(r.id)).map((r) => r.name).join(', ') : 'No role'}</span>
              </button>
            </li>
          ))}
        </ul>
        {!ws.people.length && <p className="notice small">No people yet. Add someone, then give them a role.</p>}
        <button className="btn primary" disabled={broken} onClick={add}><Icon name="plus" size={15} /> Add person</button>
      </div>
      {person ? (
        <PersonEditor key={person.id} person={person} ws={ws} onEdit={onEdit} broken={broken} goRoles={goRoles} onRemove={() => void remove(person)} />
      ) : (
        <p className="hint">Choose a person to edit, or add one.</p>
      )}
    </div>
  )
}

function PersonEditor(props: { person: Person; ws: WorkspaceFile; onEdit: EditWs; broken: boolean; goRoles(): void; onRemove(): void }) {
  const { person: p, ws, onEdit } = props
  const kit = useKit()
  const set = (patch: Partial<Person>) => {
    onEdit((w) => updatePerson(w, p.id, patch))
  }
  const pick = async (file: File | undefined) => {
    if (!file) return
    try {
      set({ icon: await pictureFromFile(file) })
    } catch (e) {
      kit.toast(e instanceof Error ? e.message : 'That file could not be read as a picture.', 'error')
    }
  }
  const text = (key: 'name' | 'title' | 'email' | 'phone', label: string, type = 'text') => (
    <label className="field">
      <span>{label}</span>
      <input id={key === 'name' ? 'f-person-name' : undefined} type={type} disabled={props.broken} value={p[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })} />
    </label>
  )
  return (
    <div className="person-edit">
      <div className="person-head">
        <Avatar person={p} size={48} />
        <div className="grow">
          <strong>{p.name}</strong>
          {p.title && <div className="hint">{p.title}</div>}
        </div>
        <button className="icon-btn small danger" aria-label={`Remove ${p.name}`} disabled={props.broken} onClick={props.onRemove}><Icon name="trash" size={15} /></button>
      </div>
      <div className="form-grid">
        {text('name', 'Name')}
        {text('title', 'Job title')}
        {text('email', 'Email', 'email')}
        {text('phone', 'Phone', 'tel')}
      </div>
      <fieldset className="icon-field" disabled={props.broken}>
        <legend>Icon</legend>
        <input aria-label="Icon characters" placeholder="Emoji or letters" maxLength={8} value={p.icon && validIcon(p.icon) && !p.icon.startsWith('data:') ? p.icon : ''} onChange={(e) => set({ icon: e.target.value })} />
        <label className="btn small">
          <Icon name="image" size={15} /> Picture…
          <input type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        <select aria-label="Icon colour" value={p.color ?? ''} onChange={(e) => set({ color: e.target.value || undefined })}>
          <option value="">Accent colour</option>
          {LANE_COLORS.map((c) => <option key={c.hex} value={c.hex}>{c.name}</option>)}
        </select>
        {p.icon && <button className="btn small" onClick={() => set({ icon: '' })}>Use initials</button>}
      </fieldset>
      <fieldset className="role-checks" disabled={props.broken}>
        <legend>Roles this person fills</legend>
        {ws.roles.length === 0 && <p className="hint">There are no shared roles yet. <button className="link" onClick={props.goRoles}>Add some</button>.</p>}
        {ws.roles.map((r) => (
          <label key={r.id} className="check">
            <input type="checkbox" checked={p.roles.includes(r.id)} onChange={(e) => set({ roles: e.target.checked ? [...p.roles, r.id] : p.roles.filter((x) => x !== r.id) })} /> {r.name}
            {r.department && <span className="hint"> · {r.department}</span>}
          </label>
        ))}
      </fieldset>
      <label className="field">
        <span>Notes</span>
        <textarea rows={3} disabled={props.broken} value={p.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
      </label>
    </div>
  )
}

function SharedRoles({ workspace: ws, file, onEditProcess, onEdit, broken }: PeopleDialogProps) {
  const kit = useKit()
  const [name, setName] = useState('')
  const [dept, setDept] = useState('')
  const add = () => {
    if (!name.trim()) return
    onEdit((w) => addWorkspaceRole(w, name, dept).ws)
    setName('')
    document.getElementById('f-shared-role')?.focus()
  }
  const remove = async (id: string, label: string) => {
    const who = peopleForRole(ws, id).length
    if (who) {
      const a = await kit.confirm({
        title: `Remove ${label}?`,
        body: <p>{who} {who === 1 ? 'person fills' : 'people fill'} this role. They stay on the list without it. Processes keep their own copy of the role.</p>,
        actions: [{ label: 'Remove', value: 'ok', danger: true }, { label: 'Keep', value: 'cancel', primary: true }],
      })
      if (a !== 'ok') return
    }
    onEdit((w) => deleteWorkspaceRole(w, id))
  }
  const missingHere = useMemo(() => (file ? adoptRoles(ws, file).added : []), [ws, file])
  const missingThere = useMemo(() => (file ? ws.roles.filter((r) => importRoles(file, ws, [r.id]) !== file) : []), [ws, file])
  return (
    <div className="setup">
      <p className="hint">Shared roles are the same in every process of this workspace. A role in a process is matched to a shared role by its id, then by its name, which is how a process shows who fills it.</p>
      {!ws.roles.length && <p className="notice small">No shared roles yet. Add one below{file ? ', or copy the roles of the open process' : ''}.</p>}
      <ul className="setup-list">
        {ws.roles.map((r, i) => (
          <li key={r.id} className="setup-row">
            <input aria-label={`Name of shared role ${i + 1}`} disabled={broken} value={r.name} onChange={(e) => e.target.value.trim() && onEdit((w) => updateWorkspaceRole(w, r.id, { name: e.target.value }))} />
            <input aria-label={`Department of ${r.name}`} placeholder="Department (optional)" disabled={broken} value={r.department ?? ''} onChange={(e) => onEdit((w) => updateWorkspaceRole(w, r.id, { department: e.target.value }))} />
            <span className="usage" title="People who fill this role">{peopleForRole(ws, r.id).length} {peopleForRole(ws, r.id).length === 1 ? 'person' : 'people'}</span>
            <span className="row-buttons">
              <button className="icon-btn small" aria-label={`Move ${r.name} up`} disabled={broken || i === 0} onClick={() => onEdit((w) => moveWorkspaceRole(w, r.id, -1))}><Icon name="arrowUp" size={15} /></button>
              <button className="icon-btn small" aria-label={`Move ${r.name} down`} disabled={broken || i === ws.roles.length - 1} onClick={() => onEdit((w) => moveWorkspaceRole(w, r.id, 1))}><Icon name="arrowDown" size={15} /></button>
              <button className="icon-btn small danger" aria-label={`Remove ${r.name}`} disabled={broken} onClick={() => void remove(r.id, r.name)}><Icon name="trash" size={15} /></button>
            </span>
          </li>
        ))}
      </ul>
      <form className="setup-add" onSubmit={(e) => (e.preventDefault(), add())}>
        <input id="f-shared-role" aria-label="New shared role name" placeholder="New shared role, such as Finance clerk" disabled={broken} value={name} onChange={(e) => setName(e.target.value)} />
        <input aria-label="New shared role department" placeholder="Department (optional)" disabled={broken} value={dept} onChange={(e) => setDept(e.target.value)} />
        <button className="btn primary" type="submit" disabled={broken || !name.trim()}><Icon name="plus" size={15} /> Add role</button>
      </form>
      {file && (
        <>
          <h4>The open process: {file.name ?? file.id}</h4>
          <div className="row-actions">
            <button className="btn small" disabled={broken || !missingHere.length} onClick={() => onEdit((w) => adoptRoles(w, file).ws)} title={missingHere.join(', ')}>
              Share its {missingHere.length} {missingHere.length === 1 ? 'role' : 'roles'} with the workspace
            </button>
            <button className="btn small" disabled={!onEditProcess || !missingThere.length} onClick={() => onEditProcess?.((f) => importRoles(f, ws, missingThere.map((r) => r.id)))} title={missingThere.map((r) => r.name).join(', ')}>
              Add {missingThere.length} shared {missingThere.length === 1 ? 'role' : 'roles'} to it
            </button>
          </div>
          <p className="hint">Roles are matched by name, so a role is never added twice.</p>
        </>
      )}
    </div>
  )
}
