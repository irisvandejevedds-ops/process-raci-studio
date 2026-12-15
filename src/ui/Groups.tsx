// Process groups: moving a process into a group, and the groups' own actions.
import { useEffect, useMemo, useState } from 'react'
import type { Studio } from '../studio'
import { addGroup, assignProcess, groupOf, groupPath, groupTree, type GroupNode } from '../workspace'
import { Dialog } from './kit'

/** The groups in tree order with how deep each one is, for lists. */
export function flatGroups(nodes: GroupNode[], depth = 0): { id: string; name: string; depth: number }[] {
  return nodes.flatMap((n) => [{ id: n.group.id, name: n.group.name, depth }, ...flatGroups(n.children, depth + 1)])
}

/** Choose the group a process belongs to, or make a new one for it. */
export function MoveToGroupDialog({ s, path, onClose }: { s: Studio; path: string; onClose(): void }) {
  const ws = s.workspace
  useEffect(() => {
    void s.ensureCatalog()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const entry = s.catalog.entries.find((e) => e.path === path)
  const id = entry?.file?.id
  const current = id ? groupOf(ws, id)?.id : undefined
  const list = useMemo(() => flatGroups(groupTree(ws)), [ws])
  const [choice, setChoice] = useState<string | undefined | null>(null)
  const [fresh, setFresh] = useState('')
  const value = choice === null ? current ?? '' : choice ?? ''
  const name = entry?.file?.name ?? id ?? path

  const apply = () => {
    if (!id) return
    const wanted = fresh.trim()
    s.editWorkspace((w) => {
      if (wanted) {
        const made = addGroup(w, wanted)
        return assignProcess(made.ws, id, made.id)
      }
      return assignProcess(w, id, value || undefined)
    })
    onClose()
  }

  return (
    <Dialog title={`Move “${name}” to a group`} size="small" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!id || (!fresh.trim() && value === (current ?? ''))} onClick={apply}>Move</button></>}>
      {!s.catalogReady && <p className="hint" role="status">Reading the process…</p>}
      {s.catalogReady && !id && <p className="problem">This file could not be read as a process, so it cannot be put in a group.</p>}
      {id && (
        <form onSubmit={(e) => (e.preventDefault(), apply())}>
          <fieldset className="group-pick">
            <legend>Group</legend>
            <label className="template"><input type="radio" name="group" checked={value === '' && !fresh.trim()} onChange={() => (setChoice(undefined), setFresh(''))} /> <b>No group</b></label>
            {list.map((g) => (
              <label key={g.id} className="template" style={{ marginLeft: g.depth * 16 }}>
                <input type="radio" name="group" checked={value === g.id && !fresh.trim()} onChange={() => (setChoice(g.id), setFresh(''))} /> <b>{g.name}</b>
                {groupPath(ws, g.id).length > 1 && <span>{groupPath(ws, g.id).join(' / ')}</span>}
              </label>
            ))}
          </fieldset>
          <label className="field">
            <span>Or a new group</span>
            <input id="f-new-group" placeholder="Month end" value={fresh} onChange={(e) => setFresh(e.target.value)} />
          </label>
          <p className="hint">Groups are kept in the workspace file, next to the roles and people, so everyone who opens this workspace sees them.</p>
        </form>
      )}
    </Dialog>
  )
}
