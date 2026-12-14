// The window: toolbar, file list, diagram, side panel, and the dialogs they open.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { bandAt } from './layout'
import {
  NODE_H, addLink, addStep, deleteLink, deleteStep, duplicateStep, flowOrder, layout, moveStep, tidy,
  type Point, type ProcessFile,
} from './model'
import { SettingsProvider, useSettings } from './settings'
import { sampleFile } from './templates'
import { statusText, useStudio } from './studio'
import { byStep, validate, type Issue } from './validate'
import { Canvas, type CanvasApi, type Selection } from './ui/Canvas'
import { HelpDialog, InfoDialog, NewDialog, SettingsDialog } from './ui/Dialogs'
import { Editor } from './ui/Editor'
import { Explorer } from './ui/Explorer'
import { Icon } from './ui/icons'
import { KitProvider, Menu, useKit, useWide, type MenuItem } from './ui/kit'
import { Matrix } from './ui/Matrix'
import { Palette, type Command } from './ui/Palette'
import { JsonPanel, Problems } from './ui/Panels'
import { SetupDialog } from './ui/Setup'
import { ExportDialog, GitHubDialog, ImportDialog } from './ui/Transfer'
import type { SavedConnection } from './storage/github'
import { supportsLocalFolders, recentFolders, type RecentFolder } from './storage/local'
import { savedConnections } from './storage/github'

type Tab = 'matrix' | 'details' | 'problems' | 'json'
type Dlg =
  | { kind: 'new'; folder?: string }
  | { kind: 'import' }
  | { kind: 'export' }
  | { kind: 'github'; prefill?: SavedConnection }
  | { kind: 'setup'; tab?: 'roles' | 'lanes' }
  | { kind: 'settings'; section?: 'checks' }
  | { kind: 'info' }
  | { kind: 'help' }
  | { kind: 'palette' }

const TABS: [Tab, string][] = [['matrix', 'RACI'], ['details', 'Details'], ['problems', 'Problems'], ['json', 'JSON']]

/** True while the person is typing in a field, so single-key shortcuts must stay out of the way. */
const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  if (!el?.tagName) return false
  return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable
}

function Shell() {
  const { settings, set, reset } = useSettings()
  const kit = useKit()
  const s = useStudio()
  const wide = useWide(860)
  const canvas = useRef<CanvasApi>(null)
  const [selection, setSelection] = useState<Selection>(null)
  const [tab, setTab] = useState<Tab>('matrix')
  const [focusRole, setFocusRole] = useState<string>()
  // one-shot request to put the cursor in the name field of a step or link ("step:id" / "link:id")
  const [focusReq, setFocusReq] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dlg | null>(null)

  const file = s.file
  const issues = useMemo<Issue[]>(() => (s.open ? validate(file, settings.rules) : []), [s.open, file, settings.rules])
  const issuesByStep = useMemo(() => byStep(issues), [issues])
  const roleNames = useMemo(() => new Map(file.roles.map((r) => [r.id, r.name])), [file.roles])
  const roomy = useWide(1500)
  const [overlay, setOverlay] = useState(false)
  // beside the diagram on wide screens (open by default only when there is room), over it on a phone
  const explorer = wide ? settings.drawer ?? roomy : overlay
  const toggleFiles = () => (wide ? set({ drawer: !explorer }) : setOverlay((o) => !o))
  const panelOn = settings.panel
  const docKey = `${s.path ?? ''}|${file.id}`
  const selectedStep = selection?.kind === 'step' ? selection.id : undefined

  // a different process: forget what was selected
  useEffect(() => {
    setSelection(null)
    setFocusRole(undefined)
    setTab((t) => (t === 'details' ? 'matrix' : t))
  }, [docKey, s.open])
  // a pending "put the cursor in the name field" only applies to the thing it was asked for
  useEffect(() => {
    const now = selection ? `${selection.kind}:${selection.id}` : null
    setFocusReq((r) => (r && r !== now ? null : r))
  }, [selection])
  // things that disappeared (undo, delete) cannot stay selected
  useEffect(() => {
    if (selection?.kind === 'step' && !file.nodes.some((n) => n.id === selection.id)) setSelection(null)
    if (selection?.kind === 'link' && !file.edges.some((e) => e.id === selection.id)) setSelection(null)
    if (focusRole && !file.roles.some((r) => r.id === focusRole)) setFocusRole(undefined)
  }, [file, selection, focusRole])

  const showPanel = useCallback((next: Tab) => {
    setTab(next)
    if (!settings.panel) set({ panel: true })
  }, [settings.panel, set])

  // ---- editing actions ----

  const select = (sel: Selection) => {
    setSelection(sel)
    if (sel) showPanel('details')
    else setTab((t) => (t === 'details' ? 'matrix' : t))
  }
  const askName = (sel: NonNullable<Selection>) => setFocusReq(`${sel.kind}:${sel.id}`)
  const backToDiagram = (sel: NonNullable<Selection>) => {
    if (sel.kind === 'step') canvas.current?.focusStep(sel.id)
    else (document.activeElement as HTMLElement | null)?.blur()
  }

  const addAfter = (after?: string, type = 'task') => {
    const f = s.getFile()
    const anchor = after ?? selectedStep
    const made = addStep(f, { type, after: anchor })
    s.edit(() => made.file)
    setSelection({ kind: 'step', id: made.id })
    showPanel('details')
    askName({ kind: 'step', id: made.id })
    setTimeout(() => canvas.current?.reveal(made.id), 80)
  }

  const create = (source: string | undefined, at: Point) => {
    const f = s.getFile()
    const band = bandAt(layout(f), at.y + NODE_H / 2)
    const made = addStep(f, { after: source, lane: band?.id })
    s.edit(() => moveStep(made.file, made.id, at))
    setSelection({ kind: 'step', id: made.id })
    showPanel('details')
    askName({ kind: 'step', id: made.id })
  }

  const connect = (source: string, target: string) => {
    const f = s.getFile()
    const next = addLink(f, source, target)
    if (next === f) return void kit.toast(source === target ? 'A step cannot link to itself.' : 'Those steps are already linked.', 'info')
    s.edit(() => next)
    if (f.nodes.find((n) => n.id === source)?.type === 'decision') {
      const link = { kind: 'link' as const, id: next.edges[next.edges.length - 1].id }
      setSelection(link)
      showPanel('details')
      askName(link)
    }
  }

  const remove = (sel: NonNullable<Selection>) => {
    const f = s.getFile()
    if (sel.kind === 'step') {
      const name = f.nodes.find((n) => n.id === sel.id)?.label || 'the step'
      s.edit((x) => deleteStep(x, sel.id))
      kit.toast(`Deleted “${name}”`, 'info', { label: 'Undo', run: s.undo })
    } else {
      s.edit((x) => deleteLink(x, sel.id))
      kit.toast('Deleted the link', 'info', { label: 'Undo', run: s.undo })
    }
    setSelection(null)
  }

  const duplicate = (id: string) => {
    const made = duplicateStep(s.getFile(), id)
    s.edit(() => made.file)
    setSelection({ kind: 'step', id: made.id })
    showPanel('details')
    askName({ kind: 'step', id: made.id })
  }

  const doTidy = () => {
    s.edit(tidy)
    setTimeout(() => canvas.current?.fit(), 60)
  }
  const edit = (fn: (f: ProcessFile) => ProcessFile, key?: string) => s.edit(fn, key)
  const walk = (dir: 'left' | 'right' | 'up' | 'down') => {
    const f = s.getFile()
    const order = flowOrder(f)
    let next: string | undefined
    if (!selectedStep) next = order[0]?.id
    else if (dir === 'right') next = f.edges.find((e) => e.source === selectedStep)?.target
    else if (dir === 'left') next = f.edges.find((e) => e.target === selectedStep)?.source
    else next = order[order.findIndex((n) => n.id === selectedStep) + (dir === 'down' ? 1 : -1)]?.id
    if (!next) return
    setSelection({ kind: 'step', id: next })
    canvas.current?.reveal(next)
  }

  const openSample = async () => {
    await s.adopt(sampleFile(), 'Invoice approval')
    setDialog(null)
  }

  // ---- commands (palette and menus) ----

  const open = s.open
  const commands: Command[] = [
    { id: 'new', label: 'New process…', icon: 'plus', words: 'create blank template', run: () => setDialog({ kind: 'new' }) },
    { id: 'import', label: 'Import…', icon: 'upload', words: 'open paste csv markdown mermaid json excel', run: () => setDialog({ kind: 'import' }) },
    { id: 'sample', label: 'Open the sample process', icon: 'sparkles', words: 'example demo invoice', run: () => void openSample() },
    { id: 'save', label: 'Save', hint: 'Ctrl S', icon: 'save', disabled: !open, words: 'commit', run: () => void s.save() },
    { id: 'saveas', label: 'Save as…', hint: 'Ctrl Shift S', icon: 'save', disabled: !open, words: 'rename copy', run: () => void s.saveAs() },
    { id: 'export', label: 'Export…', icon: 'download', disabled: !open, words: 'svg png picture mermaid markdown csv excel monday board download', run: () => setDialog({ kind: 'export' }) },
    { id: 'undo', label: 'Undo', hint: 'Ctrl Z', icon: 'undo', disabled: !s.canUndo, run: s.undo },
    { id: 'redo', label: 'Redo', hint: 'Ctrl Shift Z', icon: 'redo', disabled: !s.canRedo, run: s.redo },
    { id: 'add-task', label: 'Add a task', hint: 'N', icon: 'plus', disabled: !open, words: 'step', run: () => addAfter() },
    { id: 'add-decision', label: 'Add a decision', icon: 'plus', disabled: !open, words: 'step branch yes no', run: () => addAfter(undefined, 'decision') },
    { id: 'add-start', label: 'Add a start', icon: 'plus', disabled: !open, run: () => addAfter(undefined, 'start') },
    { id: 'add-end', label: 'Add an end', icon: 'plus', disabled: !open, run: () => addAfter(undefined, 'end') },
    { id: 'tidy', label: 'Tidy the layout', icon: 'sparkles', disabled: !open, words: 'arrange organise clean', run: doTidy },
    { id: 'fit', label: 'Fit the diagram in the window', hint: 'F', icon: 'fit', disabled: !open, words: 'zoom', run: () => canvas.current?.fit() },
    { id: 'roles', label: 'Roles…', icon: 'users', disabled: !open, words: 'people columns', run: () => setDialog({ kind: 'setup', tab: 'roles' }) },
    { id: 'lanes', label: 'Lanes…', icon: 'rows', disabled: !open, words: 'swimlanes departments', run: () => setDialog({ kind: 'setup', tab: 'lanes' }) },
    { id: 'info', label: 'About this process…', icon: 'file', disabled: !open, words: 'name description rename', run: () => setDialog({ kind: 'info' }) },
    { id: 'tab-matrix', label: 'Show the RACI table', icon: 'matrix', disabled: !open, run: () => showPanel('matrix') },
    { id: 'tab-problems', label: 'Show problems', icon: 'alert', disabled: !open, words: 'check validate', run: () => showPanel('problems') },
    { id: 'tab-json', label: 'Show the JSON', icon: 'file', disabled: !open, words: 'source text', run: () => showPanel('json') },
    { id: 'files', label: explorer ? 'Hide the file list' : 'Show the file list', hint: 'B', icon: 'sidebar', run: toggleFiles },
    { id: 'panel', label: panelOn ? 'Hide the side panel' : 'Show the side panel', hint: 'M', icon: 'panel', run: () => set({ panel: !panelOn }) },
    { id: 'browser', label: 'Keep processes in this browser', icon: 'globe', words: 'workspace storage', run: () => void s.openBrowserStore() },
    { id: 'folder', label: 'Open a folder on this computer…', icon: 'folder', disabled: !supportsLocalFolders(), words: 'workspace storage disk local', run: () => void s.openFolder() },
    { id: 'github', label: 'Connect to a GitHub repository…', icon: 'github', words: 'workspace storage git', run: () => setDialog({ kind: 'github' }) },
    { id: 'theme-dark', label: 'Dark theme', icon: 'palette', words: 'appearance night', run: () => set({ theme: 'dark' }) },
    { id: 'theme-light', label: 'Light theme', icon: 'palette', words: 'appearance day', run: () => set({ theme: 'light' }) },
    { id: 'theme-system', label: 'Match the device theme', icon: 'palette', run: () => set({ theme: 'system' }) },
    { id: 'settings', label: 'Settings…', icon: 'sliders', words: 'preferences options', run: () => setDialog({ kind: 'settings' }) },
    { id: 'checks', label: 'Choose which checks run…', icon: 'sliders', words: 'rules validation problems', run: () => setDialog({ kind: 'settings', section: 'checks' }) },
    { id: 'help', label: 'Help and shortcuts', hint: '?', icon: 'help', words: 'keyboard raci guide', run: () => setDialog({ kind: 'help' }) },
    { id: 'close', label: 'Close this process', icon: 'close', disabled: !open, run: () => void s.closeDoc() },
  ]

  // ---- keyboard ----

  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    const mod = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    const inDialog = !!(e.target as HTMLElement | null)?.closest?.('dialog') || !!document.querySelector('dialog[open]')
    const inMatrixCell = !!(e.target as HTMLElement | null)?.closest?.('[data-cell]')
    if (mod && k === 's') {
      e.preventDefault()
      if (open) void (e.shiftKey ? s.saveAs() : s.save())
      return
    }
    if (mod && k === 'k') {
      e.preventDefault()
      if (!inDialog) setDialog({ kind: 'palette' })
      return
    }
    if (inDialog) return
    if (mod && (k === 'z' || k === 'y')) {
      // the app keeps its own history, so the browser's per-field undo stays out of the way
      if ((e.target as HTMLElement | null)?.closest?.('.json-edit')) return
      e.preventDefault()
      if (k === 'y' || e.shiftKey) s.redo()
      else s.undo()
      return
    }
    if (typing(e.target) || e.altKey) return
    if (mod && k === 'd' && selectedStep) {
      e.preventDefault()
      duplicate(selectedStep)
      return
    }
    if (mod) return
    if (e.key === '?' || (e.key === '/' && !e.shiftKey)) {
      e.preventDefault()
      setDialog({ kind: e.key === '?' ? 'help' : 'palette' })
      return
    }
    if ((e.target as HTMLElement | null)?.closest?.('[role="menu"]')) return
    if (!open) return
    if (k === 'n' && !inMatrixCell) (e.preventDefault(), addAfter())
    else if (k === 'f' && !inMatrixCell) (e.preventDefault(), canvas.current?.fit())
    else if (k === 'b' && !inMatrixCell) (e.preventDefault(), toggleFiles())
    else if (k === 'm' && !inMatrixCell) (e.preventDefault(), set({ panel: !panelOn }))
    else if ((e.key === 'Enter' || e.key === 'F2') && selection && !(e.target as HTMLElement | null)?.closest?.('button, a, summary')) {
      e.preventDefault()
      showPanel('details')
      askName(selection)
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selection && !inMatrixCell) {
      e.preventDefault()
      remove(selection)
    } else if (e.key === 'Escape') setSelection(null)
    else if (!inMatrixCell && e.key.startsWith('Arrow') && !(e.target as HTMLElement | null)?.closest?.('.react-flow__controls, .matrix, .explorer')) {
      e.preventDefault()
      walk(e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : e.key === 'ArrowUp' ? 'up' : 'down')
    }
  }
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  // ---- pieces ----

  // On a phone the header only has room for the essentials, so the rest lives here.
  const phoneItems: MenuItem[] = wide
    ? []
    : [
        { label: 'Import…', icon: 'upload', onSelect: () => setDialog({ kind: 'import' }) },
        { label: 'Export…', icon: 'download', disabled: !open, onSelect: () => setDialog({ kind: 'export' }) },
        { label: 'Add a decision', icon: 'plus', disabled: !open, onSelect: () => addAfter(undefined, 'decision') },
        { label: 'Fit the diagram in the window', icon: 'fit', disabled: !open, onSelect: () => canvas.current?.fit() },
        'sep',
      ]
  const moreItems: MenuItem[] = [
    ...phoneItems,
    { label: 'Save as…', icon: 'save', hint: 'Ctrl+Shift+S', disabled: !open, onSelect: () => void s.saveAs() },
    { label: 'Discard changes since the last save', icon: 'undo', disabled: !open || s.isNew || !s.dirty, onSelect: () => void s.revert() },
    { label: 'About this process…', icon: 'file', disabled: !open, onSelect: () => setDialog({ kind: 'info' }) },
    { label: 'Roles and lanes…', icon: 'users', disabled: !open, onSelect: () => setDialog({ kind: 'setup' }) },
    { label: 'Tidy the layout', icon: 'sparkles', disabled: !open, onSelect: doTidy },
    { label: 'Close this process', icon: 'close', disabled: !open, onSelect: () => void s.closeDoc() },
    'sep',
    { label: 'Settings…', icon: 'sliders', onSelect: () => setDialog({ kind: 'settings' }) },
    { label: 'Find or run a command…', icon: 'search', hint: 'Ctrl+K', onSelect: () => setDialog({ kind: 'palette' }) },
    { label: 'Help and shortcuts', icon: 'help', hint: '?', onSelect: () => setDialog({ kind: 'help' }) },
  ]
  const addItems: MenuItem[] = [
    { label: 'Task', icon: 'plus', hint: 'N', onSelect: () => addAfter() },
    { label: 'Decision', icon: 'plus', onSelect: () => addAfter(undefined, 'decision') },
    { label: 'Start', icon: 'plus', onSelect: () => addAfter(undefined, 'start') },
    { label: 'End', icon: 'plus', onSelect: () => addAfter(undefined, 'end') },
  ]

  const problemCount = issues.length
  const status = statusText(s, settings.autosave)
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault()
    const move = (ev: PointerEvent) => set({ panelWidth: Math.round(Math.max(320, Math.min(760, window.innerWidth - ev.clientX))) })
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const panel = (
    <section className="panel" aria-label="Side panel" style={wide ? { width: settings.panelWidth } : undefined}>
      <div className="tabs" role="tablist" aria-label="Side panel">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="panel-body" onClick={() => setTab(id)}>
            {label}
            {id === 'problems' && <span className={`count${problemCount ? ' bad' : ''}`}>{problemCount}</span>}
          </button>
        ))}
      </div>
      <div className="panel-body" id="panel-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'matrix' && (
          <Matrix
            file={file}
            selected={selectedStep}
            issues={issues}
            order={settings.matrixOrder}
            focusRole={focusRole}
            onFocusRole={setFocusRole}
            onPick={(id) => (setSelection({ kind: 'step', id }), canvas.current?.reveal(id))}
            onEdit={edit}
            onSetup={() => setDialog({ kind: 'setup', tab: 'roles' })}
          />
        )}
        {tab === 'details' && (
          <Editor
            file={file}
            selection={selection}
            issues={issues}
            focusReq={focusReq}
            onFocused={() => setFocusReq(null)}
            onLeave={backToDiagram}
            onEdit={edit}
            onSelect={(sel) => (setSelection(sel), sel?.kind === 'step' && canvas.current?.reveal(sel.id))}
            onDelete={remove}
            onDuplicate={duplicate}
            onAddAfter={(id) => addAfter(id)}
            onSetup={() => setDialog({ kind: 'setup', tab: 'roles' })}
          />
        )}
        {tab === 'problems' && (
          <Problems
            issues={issues}
            file={file}
            onChecks={() => setDialog({ kind: 'settings', section: 'checks' })}
            onPick={(i) => {
              if (i.step) (setSelection({ kind: 'step', id: i.step }), canvas.current?.reveal(i.step), setTab('details'))
              else if (i.link) (setSelection({ kind: 'link', id: i.link }), setTab('details'))
              else if (i.role) (setFocusRole(i.role), setTab('matrix'))
            }}
          />
        )}
        {tab === 'json' && <JsonPanel file={file} path={s.path} onApply={(next) => edit(() => next)} />}
      </div>
    </section>
  )

  return (
    <div className={`app${explorer ? ' with-explorer' : ''}`}>
      <header className="bar">
        <button className="icon-btn" aria-label={explorer ? 'Hide the file list' : 'Show the file list'} aria-pressed={explorer} title="Files (B)" onClick={toggleFiles}><Icon name="sidebar" /></button>
        <div className="doc">
          {open ? (
            <>
              <h1 className="sr-only">{file.name || file.id}</h1>
              <button className="doc-title" title="About this process" onClick={() => setDialog({ kind: 'info' })}>{file.name || file.id}</button>
              <button
                className={`status ${s.status}${s.readOnly ? ' failed' : ''}`}
                title={s.saveError ?? (s.path ? `${s.adapter?.label} · ${s.path}` : 'Not saved yet')}
                onClick={() => (s.status === 'failed' || s.dirty) && void s.save()}
              >
                <span className="status-dot" />
                <span className="status-text">{status}</span>
              </button>
            </>
          ) : <span className="doc-title plain">Process RACI Studio</span>}
        </div>
        <span className="spacer" />
        {open && (
          <>
            <button className="icon-btn" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!s.canUndo} onClick={s.undo}><Icon name="undo" /></button>
            <button className="icon-btn" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!s.canRedo} onClick={s.redo}><Icon name="redo" /></button>
            <span className="sep" />
            <Menu label="Add a step" icon="plus" text="Add step" items={addItems} className="btn hide-narrow" caret />
            <button className="btn hide-narrow" onClick={doTidy} title="Lay the diagram out again"><Icon name="sparkles" size={16} /><span>Tidy</span></button>
            <button className="icon-btn hide-narrow" aria-label="Fit the diagram in the window" title="Fit to window (F)" onClick={() => canvas.current?.fit()}><Icon name="fit" /></button>
            <span className="sep hide-narrow" />
            <button className={`btn problems-btn${problemCount ? ' has' : ''}`} onClick={() => showPanel('problems')} title="Show problems">
              <Icon name={problemCount ? 'alert' : 'check'} size={16} /><span className="hide-narrow">{problemCount ? `${problemCount} to check` : 'All clear'}</span>
              <span className="show-narrow-inline">{problemCount || ''}</span>
            </button>
            <button className="btn hide-narrow" onClick={() => setDialog({ kind: 'setup' })}><Icon name="users" size={16} /><span>Roles and lanes</span></button>
            <button className="btn hide-narrow" onClick={() => setDialog({ kind: 'import' })}><Icon name="upload" size={16} /><span>Import</span></button>
            <button className="btn hide-narrow" onClick={() => setDialog({ kind: 'export' })}><Icon name="download" size={16} /><span>Export</span></button>
            <button className="btn primary" disabled={s.readOnly || (!s.dirty && !s.isNew)} onClick={() => void s.save()} title="Save (Ctrl+S)"><Icon name="save" size={16} /><span>{s.adapter?.autosave ? 'Save' : 'Commit'}</span></button>
          </>
        )}
        {!open && (
          <>
            <button className="btn" onClick={() => setDialog({ kind: 'new' })}><Icon name="plus" size={16} /><span>New</span></button>
            <button className="btn" onClick={() => setDialog({ kind: 'import' })}><Icon name="upload" size={16} /><span className="hide-narrow">Import</span></button>
          </>
        )}
        <Menu label="More" icon="more" items={moreItems} align="end" />
        {open && <button className="icon-btn" aria-label={panelOn ? 'Hide the side panel' : 'Show the side panel'} aria-pressed={panelOn} title="Side panel (M)" onClick={() => set({ panel: !panelOn })}><Icon name="panel" /></button>}
      </header>

      <div className="body">
        {explorer && !wide && <div className="scrim" onClick={() => setOverlay(false)} />}
        {explorer && (
          <Explorer
            s={s}
            showImportable={settings.showImportable}
            rules={settings.rules}
            onNew={(folder) => setDialog({ kind: 'new', folder })}
            onImport={() => setDialog({ kind: 'import' })}
            onGitHub={(prefill) => setDialog({ kind: 'github', prefill })}
            onClose={wide ? undefined : () => setOverlay(false)}
          />
        )}
        <main className="work">
          {open ? (
            <>
              <div className="canvas-wrap">
                <Canvas
                  ref={canvas}
                  file={file}
                  docKey={docKey}
                  selection={selection}
                  issues={issuesByStep}
                  roleNames={roleNames}
                  focusRole={focusRole}
                  settings={settings}
                  wide={wide}
                  onSelect={select}
                  onMove={(id, at) => s.edit((f) => moveStep(f, id, at))}
                  onConnect={connect}
                  onCreate={create}
                  onAddAfter={(id) => addAfter(id)}
                  onEditRequest={(sel) => (setSelection(sel), showPanel('details'), askName(sel))}
                />
                {focusRole && (
                  <div className="focus-chip" role="status">
                    Showing {roleNames.get(focusRole)}
                    <button className="icon-btn small" aria-label="Show everyone" onClick={() => setFocusRole(undefined)}><Icon name="close" size={14} /></button>
                  </div>
                )}
                {!file.nodes.length && (
                  <div className="canvas-empty">
                    <p><b>This process has no steps yet.</b></p>
                    <button className="btn primary" onClick={() => addAfter(undefined, 'start')}><Icon name="plus" size={16} /> Add the first step</button>
                  </div>
                )}
                {!wide && <button className="fab" aria-label="Add a step" onClick={() => addAfter()}><Icon name="plus" size={22} /></button>}
              </div>
              {panelOn && wide && <div className="resizer" role="separator" aria-orientation="vertical" aria-label="Resize the side panel" tabIndex={0} onPointerDown={startResize} onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') set({ panelWidth: Math.min(760, settings.panelWidth + 24) })
                if (e.key === 'ArrowRight') set({ panelWidth: Math.max(320, settings.panelWidth - 24) })
              }} />}
              {panelOn && panel}
            </>
          ) : (
            <Welcome
              loading={!s.ready || s.loading}
              workspace={s.adapter?.label}
              hasFiles={s.entries.length > 0}
              onNew={() => setDialog({ kind: 'new' })}
              onImport={() => setDialog({ kind: 'import' })}
              onSample={() => void openSample()}
              onFolder={(r) => void s.openFolder(r)}
              onGitHub={(p) => setDialog({ kind: 'github', prefill: p })}
              onBrowser={() => void s.openBrowserStore()}
              onFiles={() => (wide ? set({ drawer: true }) : setOverlay(true))}
            />
          )}
        </main>
      </div>

      {dialog?.kind === 'new' && <NewDialog folder={dialog.folder} onCreate={(t, name, folder) => void s.newProcess(t, name, folder)} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'import' && (
        <ImportDialog
          open={open ? file : undefined}
          onNew={(f, hint) => s.adopt(f, hint)}
          onMerge={(next) => edit(() => next)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'export' && <ExportDialog file={file} path={s.path} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'github' && <GitHubDialog prefill={dialog.prefill} onConnect={s.connectGitHub} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'setup' && <SetupDialog file={file} tab={dialog.tab} onEdit={edit} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'settings' && <SettingsDialog settings={settings} section={dialog.section} onChange={set} onReset={reset} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'info' && (
        <InfoDialog
          file={file}
          path={s.path}
          storage={s.adapter?.label}
          onEdit={edit}
          onRenameFile={s.path && !s.isNew ? () => (setDialog(null), void s.renamePath(s.path!)) : undefined}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'help' && <HelpDialog onClose={() => setDialog(null)} onSample={() => (setDialog(null), void openSample())} />}
      {dialog?.kind === 'palette' && (
        <Palette
          commands={commands}
          steps={open ? file.nodes.map((n) => ({ id: n.id, label: n.label, lane: file.lanes?.find((l) => l.id === n.lane)?.name })) : []}
          onStep={(id) => (setSelection({ kind: 'step', id }), showPanel('details'), canvas.current?.center(id))}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}

function Welcome(props: {
  loading: boolean
  workspace?: string
  hasFiles: boolean
  onNew(): void
  onImport(): void
  onSample(): void
  onFolder(r?: RecentFolder): void
  onGitHub(p?: SavedConnection): void
  onBrowser(): void
  onFiles(): void
}) {
  const [folders, setFolders] = useState<RecentFolder[]>([])
  const repos = savedConnections()
  useEffect(() => {
    void recentFolders().then(setFolders)
  }, [])
  return (
    <div className="welcome">
      <div className="welcome-card">
        <h1>Process RACI Studio</h1>
        <p className="lead">Draw a process as swimlanes, say who is Responsible, Accountable, Consulted and Informed for each step, and keep it all in one plain file.</p>
        {props.loading
          ? <p className="hint">Opening your files…</p>
          : (
            <>
              <div className="welcome-actions">
                <button className="btn primary big" onClick={props.onNew}><Icon name="plus" size={18} /> New process</button>
                <button className="btn big" onClick={props.onImport}><Icon name="upload" size={18} /> Import a file or table</button>
                <button className="btn big" onClick={props.onSample}><Icon name="sparkles" size={18} /> Try the sample</button>
              </div>
              {props.hasFiles && <p className="hint">Or choose a process from the file list. <button className="link" onClick={props.onFiles}>Show the file list</button></p>}
              <h2>Where processes are kept</h2>
              <p className="hint">Now: <b>{props.workspace ?? 'this browser'}</b>. Change it any time from the file list.</p>
              <div className="welcome-places">
                <button className="btn" onClick={props.onBrowser}><Icon name="globe" size={16} /> This browser</button>
                <button className="btn" disabled={!supportsLocalFolders()} title={supportsLocalFolders() ? undefined : 'Needs Chrome or Edge'} onClick={() => props.onFolder()}><Icon name="folder" size={16} /> A folder on this computer</button>
                <button className="btn" onClick={() => props.onGitHub()}><Icon name="github" size={16} /> A GitHub repository</button>
              </div>
              {(folders.length > 0 || repos.length > 0) && (
                <ul className="recents">
                  {folders.map((f) => <li key={f.id}><button className="link" onClick={() => props.onFolder(f)}><Icon name="folder" size={14} /> {f.name}</button></li>)}
                  {repos.map((r) => <li key={`${r.owner}/${r.repo}/${r.path ?? ''}`}><button className="link" onClick={() => props.onGitHub(r)}><Icon name="github" size={14} /> {r.owner}/{r.repo}{r.path ? `/${r.path}` : ''}</button></li>)}
                </ul>
              )}
            </>
          )}
      </div>
    </div>
  )
}

export default function App() {
  return (
    <SettingsProvider>
      <KitProvider>
        <ReactFlowProvider>
          <Shell />
        </ReactFlowProvider>
      </KitProvider>
    </SettingsProvider>
  )
}

