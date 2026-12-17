// Versions set by hand, with what has changed since each; and, out of the way, the automatic backups.
import { useEffect, useMemo, useState } from 'react'
import { changes, type Change } from '../diff'
import { parseProcess, serialize } from '../model'
import { importedVersions, keepVersion, readVersions, type Version } from '../versions'
import { describeError, type FileEntry, type StorageAdapter } from '../storage/types'
import type { ProcessFile } from '../types'
import { Dialog, plural } from './kit'

interface Item { key: string; title: string; hint: string; backup?: boolean; load(): Promise<string> }

const when = (at: number) => new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

export function HistoryDialog(props: { store: StorageAdapter; path: string; file: ProcessFile; entries: FileEntry[]; readOnly: boolean; onRestore(file: ProcessFile): void; onClose(): void }) {
  const { store, path, file } = props
  const [versions, setVersions] = useState<Version[]>()
  const [picked, setPicked] = useState<string>()
  const [older, setOlder] = useState<{ key: string; file?: ProcessFile; error?: string }>()
  const [name, setName] = useState('')
  const [error, setError] = useState<string>()
  const ownHistory = !store.autosave

  const refresh = () => readVersions(store, path).then(setVersions, (e) => (setVersions([]), setError(describeError(e))))
  useEffect(() => void refresh(), [store, path])

  const items: Item[] = useMemo(() => [
    ...(versions ?? []).map((v, i) => ({ key: `v${v.at}-${i}`, title: v.named ? v.label! : when(v.at), hint: v.named ? when(v.at) : (v.label ?? 'Backup'), backup: !v.named, load: async () => v.content })),
    ...importedVersions(props.entries, path).map((h) => ({ key: h.path, title: h.date, hint: 'From your original files', load: async () => (await store.read(h.path)).content })),
  ], [versions, props.entries, path, store])

  const versionItems = items.filter((x) => !x.backup)
  const backups = items.filter((x) => x.backup)
  const current = items.find((x) => x.key === picked) ?? versionItems[0]
  useEffect(() => {
    if (!current) return
    let off = false
    current.load().then(
      (text) => !off && setOlder({ key: current.key, file: parseProcess(text) }),
      (e) => !off && setOlder({ key: current.key, error: describeError(e) }),
    )
    return () => void (off = true)
  }, [current?.key])

  const shown = older && older.key === current?.key ? older : undefined
  const since = useMemo(() => (shown?.file ? changes(shown.file, file) : []), [shown?.file, file])
  const groups = [...new Set(since.map((c) => c.group))]

  const keep = async () => {
    try {
      await keepVersion(store, path, serialize(file), name.trim(), true)
      setName('')
      setPicked(undefined)
      await refresh()
    } catch (e) {
      setError(describeError(e))
    }
  }
  const restore = async () => {
    if (!shown?.file) return
    try {
      await keepVersion(store, path, serialize(file), 'Before a restore')
    } catch (e) {
      return setError(`Not restored, because the present version could not be kept: ${describeError(e)}`)
    }
    props.onRestore(shown.file)
    props.onClose()
  }

  const row = (x: Item) => (
    <li key={x.key}><button type="button" aria-current={x.key === current?.key} onClick={() => setPicked(x.key)}><b>{x.title}</b><span>{x.hint}</span></button></li>
  )

  return (
    <Dialog title="Versions" size="large" onClose={props.onClose}>
      {ownHistory && <p className="hint">Each commit is kept in your repository’s history on GitHub. The list below holds only the dated copies from an import.</p>}
      {!ownHistory && !props.readOnly && (
        <form className="version-keep" onSubmit={(e) => (e.preventDefault(), void (name.trim() && keep()))}>
          <input aria-label="Name for this version" placeholder="Name the process as it is now, such as Signed off" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn" disabled={!name.trim()}>Set version</button>
        </form>
      )}
      {error && <p className="problem">{error}</p>}
      {versions && !versionItems.length && <p className="notice">No versions yet. Set one when the process reaches a point you want to come back to.</p>}
      {!!items.length && (
        <div className="versions">
          <div className="version-list">
            <ul aria-label="Versions">{versionItems.map(row)}</ul>
            {!!backups.length && (
              <details>
                <summary>Automatic backups ({backups.length})</summary>
                <p className="hint">A safety net, not versions: one a day, taken before the first change.</p>
                <ul aria-label="Automatic backups">{backups.map(row)}</ul>
              </details>
            )}
          </div>
          <section aria-live="polite">
            {!current && <p className="hint">Pick a backup to see it.</p>}
            {shown?.error && <p className="problem">{shown.error}</p>}
            {shown?.file && (
              <>
                <div className="version-head">
                  <b>{since.length ? `${plural(since.length, 'change')} from this version to now` : 'Same as now'}</b>
                  {!props.readOnly && <button className="btn primary" disabled={!since.length} onClick={() => void restore()}>Restore this version</button>}
                </div>
                {groups.map((g: Change['group']) => (
                  <div key={g}>
                    <h4>{g}</h4>
                    <ul className="change-list">{since.filter((c) => c.group === g).map((c, i) => <li key={i}>{c.text}</li>)}</ul>
                  </div>
                ))}
              </>
            )}
          </section>
        </div>
      )}
    </Dialog>
  )
}
