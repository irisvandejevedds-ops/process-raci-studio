// The file list on the left: where processes are kept, and a way to open, create and manage them.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { parseProcess } from '../model'
import type { Studio } from '../studio'
import { recentFolders, supportsLocalFolders, forgetFolder, type RecentFolder } from '../storage/local'
import { savedConnections, forgetConnection, type SavedConnection } from '../storage/github'
import { basename, isProcessPath, type FileEntry } from '../storage/types'
import { validate, type RuleConfig } from '../validate'
import { Icon } from './icons'
import { ContextMenu, Menu, useKit, type MenuItem } from './kit'

interface Tree { name: string; path: string; folders: Map<string, Tree>; files: FileEntry[] }

function build(entries: FileEntry[]): Tree {
  const root: Tree = { name: '', path: '', folders: new Map(), files: [] }
  for (const e of entries) {
    const parts = e.path.split('/')
    let at = root
    for (let i = 0; i < parts.length - 1; i++) {
      const path = parts.slice(0, i + 1).join('/')
      if (!at.folders.has(parts[i])) at.folders.set(parts[i], { name: parts[i], path, folders: new Map(), files: [] })
      at = at.folders.get(parts[i])!
    }
    at.files.push(e)
  }
  return root
}

const shown = (e: FileEntry) => (isProcessPath(e.path) ? basename(e.path).replace(/\.raci\.json$/i, '') : basename(e.path))

export function Explorer(props: {
  s: Studio
  showImportable: boolean
  rules: RuleConfig
  onNew(folder?: string): void
  onImport(): void
  onGitHub(prefill?: SavedConnection): void
  onClose?: () => void
}) {
  const { s } = props
  const kit = useKit()
  const [filter, setFilter] = useState('')
  const [closed, setClosed] = useState<Set<string>>(() => new Set(['history', 'originals']))
  const [recent, setRecent] = useState<RecentFolder[]>([])
  const [repos, setRepos] = useState<SavedConnection[]>(() => savedConnections())
  const [checks, setChecks] = useState<Map<string, number | 'error'>>(new Map())
  const [checking, setChecking] = useState(false)
  const [context, setContext] = useState<{ x: number; y: number; entry: FileEntry }>()

  const reload = useCallback(() => {
    void recentFolders().then(setRecent)
    setRepos(savedConnections())
  }, [])
  useEffect(reload, [reload, s.adapter])

  const list = useMemo(() => {
    const needle = filter.trim().toLowerCase()
    return s.entries.filter((e) => (props.showImportable || isProcessPath(e.path)) && (!needle || e.path.toLowerCase().includes(needle)))
  }, [s.entries, filter, props.showImportable])
  const tree = useMemo(() => build(list), [list])
  const unsaved = s.open && s.path && !s.entries.some((e) => e.path === s.path)

  const checkAll = async () => {
    const ad = s.adapter
    if (!ad) return
    setChecking(true)
    const next = new Map<string, number | 'error'>()
    for (const e of s.entries.filter((x) => isProcessPath(x.path)).slice(0, 60)) {
      try {
        next.set(e.path, validate(parseProcess((await ad.read(e.path)).content), props.rules).length)
      } catch {
        next.set(e.path, 'error')
      }
    }
    setChecks(next)
    setChecking(false)
    const bad = [...next.values()].filter((v) => v === 'error' || v > 0).length
    kit.toast(bad ? `${bad} of ${next.size} files need a look.` : `All ${next.size} files pass the checks.`, bad ? 'info' : 'success')
  }

  const workspaceItems: MenuItem[] = [
    { header: 'Keep processes in' },
    { label: 'This browser', icon: 'globe', checked: s.adapter?.kind === 'browser' || s.adapter?.kind === 'memory', onSelect: () => void s.openBrowserStore() },
    { label: 'A folder on this computer…', icon: 'folder', disabled: !supportsLocalFolders(), hint: supportsLocalFolders() ? undefined : 'Chrome or Edge', onSelect: () => void s.openFolder().then(reload) },
    { label: 'A GitHub repository…', icon: 'github', onSelect: () => props.onGitHub() },
    ...(recent.length ? ([{ header: 'Recent folders' }, ...recent.map((r): MenuItem => ({ label: r.name, icon: 'folder', onSelect: () => void s.openFolder(r).then(reload) }))] as MenuItem[]) : []),
    ...(repos.length ? ([{ header: 'Recent repositories' }, ...repos.map((r): MenuItem => ({ label: `${r.owner}/${r.repo}${r.path ? `/${r.path}` : ''}`, icon: 'github', onSelect: () => props.onGitHub(r) }))] as MenuItem[]) : []),
    ...(recent.length || repos.length ? (['sep', { label: 'Forget recent places', icon: 'trash', onSelect: () => (recent.forEach((r) => void forgetFolder(r.id)), repos.forEach(forgetConnection), setTimeout(reload, 50)) }] as MenuItem[]) : []),
  ]

  const closeContext = useCallback(() => setContext(undefined), [])
  const fileMenu = (e: FileEntry): MenuItem[] => [
    { label: isProcessPath(e.path) ? 'Open' : 'Import as a new process', icon: 'file', onSelect: () => (void s.openPath(e.path), props.onClose?.()) },
    { label: 'Rename…', icon: 'edit', onSelect: () => void s.renamePath(e.path) },
    ...(isProcessPath(e.path) ? ([{ label: 'Duplicate', icon: 'copy', onSelect: () => void s.duplicatePath(e.path) }] as MenuItem[]) : []),
    'sep',
    { label: 'Delete…', icon: 'trash', danger: true, onSelect: () => void s.removePath(e.path) },
  ]

  const renderFile = (e: FileEntry, depth: number) => {
    const active = s.path === e.path
    const result = checks.get(e.path)
    const isProc = isProcessPath(e.path)
    return (
      <li key={e.path} className={`file${active ? ' active' : ''}`} style={{ paddingLeft: 8 + depth * 14 }} onContextMenu={(ev) => (ev.preventDefault(), setContext({ x: ev.clientX, y: ev.clientY, entry: e }))}>
        <button className="file-main" onClick={() => (void s.openPath(e.path), props.onClose?.())} title={e.path} aria-current={active ? 'true' : undefined}>
          <Icon name={isProc ? 'file' : 'download'} size={15} />
          <span className="file-name">{shown(e)}</span>
          {active && s.dirty && <span className="dot" title="Unsaved changes" aria-label="Unsaved changes" />}
          {!isProc && <span className="tag">import</span>}
          {result === 'error' && <span className="tag bad" title="This file could not be read">error</span>}
          {typeof result === 'number' && result > 0 && <span className="tag warn" title={`${result} problems`}>{result}</span>}
          {result === 0 && <span className="tag ok" title="No problems"><Icon name="check" size={12} /></span>}
        </button>
        <Menu label={`Actions for ${shown(e)}`} icon="more" items={fileMenu(e)} align="end" className="icon-btn small" />
      </li>
    )
  }

  const renderTree = (t: Tree, depth: number): React.ReactNode[] => [
    ...[...t.folders.values()].sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((f) => {
      const open = !closed.has(f.path) || !!filter
      return [
        <li key={`d:${f.path}`} className="folder" style={{ paddingLeft: 4 + depth * 14 }}>
          <button className="folder-main" aria-expanded={open} onClick={() => setClosed((c) => { const n = new Set(c); if (n.has(f.path)) n.delete(f.path); else n.add(f.path); return n })}>
            <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} />
            <Icon name="folder" size={15} />
            <span>{f.name}</span>
          </button>
          <button className="icon-btn small" aria-label={`New process in ${f.name}`} title="New process here" onClick={() => props.onNew(f.path)}><Icon name="plus" size={14} /></button>
        </li>,
        ...(open ? renderTree(f, depth + 1) : []),
      ]
    }),
    ...t.files.map((e) => renderFile(e, depth)),
  ]

  const adapter = s.adapter
  return (
    <aside className="explorer" aria-label="Files">
      <div className="explorer-head">
        <Menu label="Change where processes are kept" items={workspaceItems} className="btn workspace" icon={adapter?.kind === 'github' ? 'github' : adapter?.kind === 'local' ? 'folder' : 'globe'}
          text={adapter?.label ?? 'Loading…'} caret />
        <div className="explorer-actions">
          <button className="icon-btn" title="New process" aria-label="New process" onClick={() => props.onNew()}><Icon name="plus" /></button>
          <button className="icon-btn" title="Import a file or paste text" aria-label="Import" onClick={props.onImport}><Icon name="upload" /></button>
          <button className="icon-btn" title="Refresh the list" aria-label="Refresh the file list" onClick={() => void s.refresh()}><Icon name="refresh" /></button>
          {props.onClose && <button className="icon-btn close-drawer" aria-label="Close the file list" onClick={props.onClose}><Icon name="close" /></button>}
        </div>
      </div>
      {adapter?.detail && <p className="explorer-detail">{adapter.detail}{adapter.persistent ? '' : ' · not kept after closing'}</p>}
      {adapter && !adapter.persistent && <p className="notice small">Your browser blocks storage here, so files last only until you close this tab. Download what you want to keep.</p>}
      <label className="search">
        <Icon name="search" size={15} />
        <input type="search" placeholder="Filter files" aria-label="Filter files" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </label>
      <div className="tree-scroll">
        {s.loading && !s.entries.length && <p className="hint pad">Loading…</p>}
        {s.wsError && (
          <div className="notice error" role="alert">
            <p>{s.wsError}</p>
            <button className="btn small" onClick={() => void s.refresh()}>Try again</button>
          </div>
        )}
        {s.msSource && (
          <div className="notice">
            <p>This folder holds Visio and Excel files. Import them to edit them as processes. Choose a new, empty folder for the result; these files are left as they are.</p>
            <button className="btn small primary" onClick={() => void s.importMsFolder()}>Import into a folder…</button>
          </div>
        )}
        <ul className="tree">
          {unsaved && (
            <li className="file active" style={{ paddingLeft: 8 }}>
              <span className="file-main"><Icon name="file" size={15} /><span className="file-name">{s.file.name ?? s.file.id}</span><span className="tag">new</span></span>
            </li>
          )}
          {renderTree(tree, 0)}
        </ul>
        {!s.loading && !s.wsError && !list.length && !s.msSource && (
          <div className="empty small">
            <p>{filter ? 'No file matches.' : 'No processes here yet.'}</p>
            {!filter && <button className="btn small primary" onClick={() => props.onNew()}>Create one</button>}
          </div>
        )}
      </div>
      <div className="explorer-foot">
        <button className="btn small" disabled={checking || !s.entries.some((e) => isProcessPath(e.path))} onClick={() => void checkAll()}>
          <Icon name="check" size={14} /> {checking ? 'Checking…' : 'Check all files'}
        </button>
      </div>
      {s.importing && (
        <div className="import-progress" role="dialog" aria-label="Importing">
          <div>
            <b>Importing…</b>
            <progress value={s.importing.done} max={1} />
            <p className="hint" aria-live="polite">{s.importing.what} · {Math.round(s.importing.done * 100)}%</p>
          </div>
        </div>
      )}
      {context && <ContextMenu at={context} label={`Actions for ${shown(context.entry)}`} items={fileMenu(context.entry)} onClose={closeContext} />}
    </aside>
  )
}
