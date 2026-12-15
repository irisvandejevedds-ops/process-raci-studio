// "View as": look at the process through one role or one person.
import type { ProcessFile, WorkspaceFile } from '../types'
import { parseViewer, processRoleIds, viewerName, viewerValue, type Viewer } from '../views'

export function ViewAs({ file, ws, viewer, onChange, className }: {
  file: ProcessFile
  ws: WorkspaceFile
  viewer: Viewer | undefined
  onChange(next: Viewer | undefined): void
  className?: string
}) {
  const people = ws.people.filter((p) => processRoleIds(file, ws, { kind: 'person', id: p.id }).length > 0)
  const value = viewerValue(viewer)
  const listed = !viewer || (viewer.kind === 'role' ? file.roles.some((r) => r.id === viewer.id) : people.some((p) => p.id === viewer.id))
  if (!file.roles.length && !ws.people.length) return null
  return (
    <label className={`view-as${className ? ` ${className}` : ''}`}>
      <span>View as</span>
      <select aria-label="View as" value={value} onChange={(e) => onChange(parseViewer(e.target.value))}>
        <option value="">Everyone</option>
        {!listed && viewer && <option value={value}>{viewerName(file, ws, viewer)} (not in this process)</option>}
        {file.roles.length > 0 && (
          <optgroup label="Roles in this process">
            {file.roles.map((r) => <option key={r.id} value={`role:${r.id}`}>{r.name}</option>)}
          </optgroup>
        )}
        {people.length > 0 && (
          <optgroup label="People">
            {people.map((p) => <option key={p.id} value={`person:${p.id}`}>{p.name}</option>)}
          </optgroup>
        )}
      </select>
    </label>
  )
}
