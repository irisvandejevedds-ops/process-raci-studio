// The review copy: processes baked into the page, read only, where a reviewer adds comments and sends them back.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { allComments, openCount, type Target } from '../comments'
import { when } from './Comments'
import { bundleText, collectReview, buildReviewFile, makeBundle, parseBundle, type ReviewBundle } from '../comments'
import { lettersFor, slug } from '../model'
import { SettingsProvider, useSettings } from '../settings'
import type { ProcessFile } from '../types'
import { Canvas, type Selection } from './Canvas'
import { CommentThread } from './Comments'
import { Icon } from './icons'
import { Dialog, KitProvider, download, plural, useKit, useWide } from './kit'
import { LETTER_NAMES, LETTER_ORDER } from './Matrix'
import { LinkText, RecordsTable } from './Records'
import { recordsOf, type RecordRow } from '../records'

const NOOP = () => {}
const SETTINGS = { edgeStyle: 'smoothstep', snap: false, minimap: false, nodeDetail: 'responsible' } as const
const NO_ISSUES = new Map<string, string[]>()

// ---- making the page ----

/** This very page, with the processes put inside. Works from the one-file build, which is the app plus its styles in one HTML file. */
export function buildReviewHtml(bundle: ReviewBundle): string {
  const scripts = Array.from(document.querySelectorAll<HTMLScriptElement>('script:not([src]):not([type])'))
  const app = scripts.sort((a, b) => b.textContent!.length - a.textContent!.length)[0]?.textContent
  const css = Array.from(document.querySelectorAll('head style')).map((s) => s.textContent).join('\n')
  if (!app || app.length < 50_000 || !css) throw new Error('Open Props Studio from the single file (props-studio.html) to make a review copy.')
  const fonts = Array.from(document.querySelectorAll<HTMLLinkElement>('head link[rel="stylesheet"]')).map((l) => `<link rel="stylesheet" href="${l.href}">`).join('\n')
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${bundle.title.replace(/[<&>]/g, '')} · Props Studio review</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
${fonts}
<style>
${css}
</style>
</head>
<body>
<div id="root"></div>
<script id="review-data" type="application/json">${bundleText(bundle)}</script>
<script>
${app}
</script>
</body>
</html>
`
}

export function ReviewExportDialog(props: { load(): Promise<{ path: string; file: ProcessFile }[]>; current?: string; onClose(): void }) {
  const kit = useKit()
  const { settings, set } = useSettings()
  const [homes, setHomes] = useState<{ path: string; file: ProcessFile }[]>()
  const [skip, setSkip] = useState<Set<string>>(new Set())
  const [title, setTitle] = useState('Aftersales process review')
  const [from, setFrom] = useState(settings.author ?? '')
  const [note, setNote] = useState('')
  useEffect(() => { void props.load().then(setHomes).catch(() => setHomes([])) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const picked = (homes ?? []).filter((h) => !skip.has(h.path))
  const have = new Set(picked.map((h) => h.file.id))
  const broken = picked.flatMap((h) => h.file.nodes.filter((n) => n.opens && !have.has(n.opens)).map((n) => `“${n.label}” in ${h.file.name ?? h.file.id} opens a process that is not included`))
  const make = () => {
    try {
      const bundle = makeBundle(picked.map((h) => h.file), { title, from, note })
      const html = buildReviewHtml(bundle)
      if (from.trim() && from.trim() !== settings.author) set({ author: from.trim() })
      download(`${slug(title, 'review')}-${new Date().toLocaleDateString('sv-SE')}.html`, html, 'text/html')
      kit.toast(`Made a review copy with ${plural(picked.length, 'process')}. Send it as a link, or zipped if your email blocks .html files.`, 'success')
      props.onClose()
    } catch (e) {
      kit.toast((e as Error).message, 'error')
    }
  }
  return (
    <Dialog
      title="Export for review"
      size="large"
      onClose={props.onClose}
      footer={<><button className="btn" onClick={props.onClose}>Cancel</button><button className="btn primary" disabled={!picked.length} onClick={make}>Make the review copy</button></>}
    >
      <p>A single page your reviewer opens by double-clicking it. They can look at the diagrams and leave comments, but cannot change the processes. They send you back a small comments file.</p>
      <label className="field"><span>Title</span><input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="row2">
        <label className="field"><span>From (shown to the reviewer)</span><input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Your name" /></label>
      </div>
      <label className="field"><span>A note for the reviewer (optional)</span><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Please tell me what is missing or wrong, especially who is Accountable." /></label>
      <fieldset>
        <legend>Processes to include</legend>
        {!homes && <p className="hint">Looking through your processes…</p>}
        {homes?.length === 0 && <p className="hint">There are no saved processes to send.</p>}
        {homes?.map((h) => (
          <label className="inline" key={h.path}>
            <input type="checkbox" checked={!skip.has(h.path)} onChange={() => setSkip((s) => { const n = new Set(s); n.has(h.path) ? n.delete(h.path) : n.add(h.path); return n })} />
            {' '}{h.file.name ?? h.file.id}{h.path === props.current ? ' (open now)' : ''}
          </label>
        ))}
        <p className="hint">Comments you already have on these are left out of the copy.</p>
        {broken.length > 0 && <p className="problem" role="note">{broken.slice(0, 3).join('; ')}{broken.length > 3 ? ` and ${broken.length - 3} more` : ''}. Tick those processes too, or the link will be greyed out for the reviewer.</p>}
      </fieldset>
    </Dialog>
  )
}

// ---- the reviewer's side ----

const saveKey = (id: string) => `review.${id}`

/** The processes as an outline: the ones nothing opens at the top, and under each the processes its steps open. */
export function outline(files: ProcessFile[]): { index: number; depth: number }[] {
  const at = new Map(files.map((f, i) => [f.id, i]))
  const opened = new Set(files.flatMap((f) => f.nodes.map((n) => n.opens).filter((x): x is string => !!x && at.has(x) && x !== f.id)))
  const out: { index: number; depth: number }[] = []
  const seen = new Set<number>()
  const walk = (i: number, depth: number) => {
    if (seen.has(i)) return
    seen.add(i)
    out.push({ index: i, depth })
    for (const n of files[i].nodes) if (n.opens && at.has(n.opens)) walk(at.get(n.opens)!, depth + 1)
  }
  files.forEach((f, i) => { if (!opened.has(f.id)) walk(i, 0) })
  files.forEach((_, i) => walk(i, 0))
  return out
}

/** Every comment the reviewer has written, for this process or for all of them. The one for the selected block is marked. */
function ReviewComments(props: { files: ProcessFile[]; at: number; selection: Selection; onGo(processIndex: number, target: Target): void }) {
  const [scope, setScope] = useState<'this' | 'all'>('this')
  const rows = props.files.flatMap((f, i) => (scope === 'this' && i !== props.at ? [] : allComments(f).map((x) => ({ ...x, i, process: f.name ?? f.id }))))
  const picked = (r: (typeof rows)[number]) => r.i === props.at && !!props.selection && r.target.kind === props.selection.kind && 'id' in r.target && r.target.id === props.selection.id
  const mark = useRef<HTMLLIElement>(null)
  useEffect(() => { mark.current?.scrollIntoView({ block: 'nearest' }) }, [props.selection, props.at, scope])
  return (
    <section className="review-comments" aria-label="All comments">
      <div className="review-comments-head">
        <b>Comments</b>
        <span className="seg" role="group" aria-label="Which comments">
          <button aria-pressed={scope === 'this'} onClick={() => setScope('this')}>Just this process</button>
          <button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>All comments</button>
        </span>
      </div>
      {rows.length === 0 && <p className="hint">{scope === 'this' ? 'No comments on this process yet.' : 'No comments yet.'}</p>}
      <ul className="comment-list">
        {rows.map((r) => {
          const hit = picked(r)
          return (
            <li key={r.comment.id} ref={hit ? mark : undefined} className={`comment${r.comment.resolved ? ' resolved' : ''}${hit ? ' picked' : ''}`}>
              <div className="comment-head">
                <b>{r.comment.author || 'Someone'}</b>
                <span className="muted">{when(r.comment.at)}</span>
              </div>
              <p>{r.comment.text}</p>
              <button className="link" onClick={() => props.onGo(r.i, r.target)}>{scope === 'all' ? `${r.process} · ` : ''}{r.target.kind === 'process' ? 'Whole process' : r.label}</button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function ReviewShell({ bundle }: { bundle: ReviewBundle }) {
  const kit = useKit()
  const { settings, set } = useSettings()
  const wide = useWide(860)
  const [files, setFiles] = useState<ProcessFile[]>(() => {
    try {
      const kept = JSON.parse(window.localStorage.getItem(saveKey(bundle.id)) ?? 'null') as ProcessFile[] | null
      if (kept && kept.length === bundle.processes.length) return kept
    } catch { /* start fresh */ }
    return bundle.processes
  })
  const [at, setAt] = useState(0)
  const [selection, setSelection] = useState<Selection>(null)
  const [note, setNote] = useState(!!bundle.note)
  const [trail, setTrail] = useState<number[]>([])
  const [register, setRegister] = useState(false)
  const [nav, setNav] = useState(() => window.innerWidth > 860)
  const file = files[at] ?? files[0]
  const processNames = useMemo(() => new Map(files.map((f) => [f.id, f.name ?? f.id])), [files])
  const tree = useMemo(() => outline(files), [files])
  const rows = useMemo(() => recordsOf(files.map((f) => ({ file: f }))), [files])
  // go to another process (a step that opens it, or a document in the register), and remember where we came from
  const goTo = (id: string, stepId?: string) => {
    const i = files.findIndex((f) => f.id === id)
    if (i < 0 || i === at && !stepId) return
    if (i !== at) setTrail((t) => [...t, at])
    setAt(i)
    setRegister(false)
    setSelection(stepId ? { kind: 'step', id: stepId } : null)
  }
  const back = () => {
    const prev = trail[trail.length - 1]
    if (prev === undefined) return
    setTrail((t) => t.slice(0, -1))
    setAt(prev)
    setSelection(null)
  }
  const first = useRef(true)

  // a reviewer's comments are kept in their browser as they go, so closing the tab loses nothing
  useEffect(() => {
    if (first.current) return void (first.current = false)
    try { window.localStorage.setItem(saveKey(bundle.id), JSON.stringify(files)) } catch { /* private mode: they last until the tab closes */ }
  }, [files, bundle.id])
  useEffect(() => { document.title = `${bundle.title} · Props Studio review` }, [bundle.title])

  const roleNames = useMemo(() => new Map(file.roles.map((r) => [r.id, r.name])), [file])
  const mine = settings.author?.trim() ? collectReview(settings.author.trim(), files).length : 0
  const edit = (fn: (f: ProcessFile) => ProcessFile) => setFiles((all) => all.map((f, i) => (i === at ? fn(f) : f)))

  const send = async () => {
    let who = settings.author?.trim()
    if (!who) {
      const name = await kit.prompt({ title: 'Your name', label: 'Name shown on your comments', ok: 'Continue', validate: (v) => (v.trim() ? undefined : 'Enter a name') })
      if (name === null) return
      who = name.trim()
      set({ author: who })
    }
    const items = collectReview(who, files)
    if (!items.length) return void kit.toast('You have not written any comments yet.', 'info')
    const name = `${slug(who, 'reviewer')}.comments.json`
    download(name, JSON.stringify(buildReviewFile(who, items), null, 2) + '\n', 'application/json')
    kit.toast(`Saved ${name} (${plural(items.length, 'comment')}). Attach it to a reply to ${bundle.from || 'the person who sent you this'}.`, 'success')
  }

  const step = selection?.kind === 'step' ? file.nodes.find((n) => n.id === selection.id) : undefined
  const link = selection?.kind === 'link' ? file.edges.find((e) => e.id === selection.id) : undefined
  const stepName = (id: string) => file.nodes.find((n) => n.id === id)?.label || id
  const laneName = file.lanes?.find((l) => l.id === step?.lane)?.name

  return (
    <div className="review-app">
      <header className="bar">
        <b className="review-title">{bundle.title}</b>
        {files.length > 1 && <button className="btn" aria-pressed={nav} aria-label="Show the list of processes" onClick={() => setNav((v) => !v)}><Icon name="menu" size={16} /> Processes</button>}
        <span className="review-current">{file.name ?? file.id}</span>
        {trail.length > 0 && <button className="btn" onClick={back}>← Back to {files[trail[trail.length - 1]]?.name ?? 'previous'}</button>}
        <span className="spacer" />
        {rows.length > 0 && <button className="btn" aria-pressed={register} onClick={() => (setRegister((v) => !v), setSelection(null))}><Icon name="doc" size={16} /> Documents ({rows.length})</button>}
        <button className="btn primary" onClick={() => void send()}><Icon name="download" size={16} /> Send my comments{mine ? ` (${mine})` : ''}</button>
      </header>
      {note && (
        <div className="review-note" role="note">
          <span>{bundle.from ? <b>{bundle.from}: </b> : null}{bundle.note}</span>
          <button className="icon-btn small" aria-label="Dismiss" onClick={() => setNote(false)}><Icon name="close" size={14} /></button>
        </div>
      )}
      <div className={`review-main${nav && files.length > 1 ? ' with-nav' : ''}`}>
        {nav && files.length > 1 && (
          <nav className="review-nav" aria-label="Processes">
            {tree.map(({ index, depth }) => {
              const f = files[index]
              const open = openCount(f.comments) + f.nodes.reduce((n, s) => n + openCount(s.comments), 0) + f.edges.reduce((n, e) => n + openCount(e.comments), 0)
              return (
                <button key={f.id} className={`nav-item${index === at && !register ? ' current' : ''}`} style={{ paddingLeft: 10 + depth * 16 }} aria-current={index === at ? 'page' : undefined} onClick={() => (index !== at && setTrail((t) => [...t, at]), setAt(index), setRegister(false), setSelection(null), !wide && setNav(false))}>
                  <span>{f.name ?? f.id}</span>
                  {open > 0 && <i className="count" title="Your open comments">{open}</i>}
                </button>
              )
            })}
          </nav>
        )}
        <div className="review-canvas">
          <Canvas
            ref={undefined}
            file={file}
            docKey={`${file.id}`}
            selection={selection}
            group={[]}
            issues={NO_ISSUES}
            roleNames={roleNames}
            settings={SETTINGS}
            wide={wide}
            readOnly
            processNames={processNames}
            onOpenProcess={(id) => goTo(id)}
            onSelect={setSelection}
            onToggle={NOOP}
            onGroup={NOOP}
            onMove={NOOP}
            onMoveMany={NOOP}
            onContext={NOOP}
            onConnect={NOOP}
            onCreate={NOOP}
            onAddAfter={NOOP}
            onEditRequest={NOOP}
          />
        </div>
        <section className="panel review-panel" aria-label="Details and comments">
          <div className="panel-body">
            {register && (
              <div className="editor" aria-label="Document register">
                <h3>Documents</h3>
                <p className="hint">Every document block in this review. Click one to see it in its process.</p>
                <RecordsTable rows={rows} onOpen={(r: RecordRow) => goTo(r.process, r.step)} />
              </div>
            )}
            {!register && !step && !link && (
              <div className="empty">
                <p><b>Click a step or a link to comment on it.</b></p>
                <p className="hint">{file.description ?? 'You can look but not change anything. Your comments are saved in this browser as you write them. When you are done, press “Send my comments” and attach the file it saves.'}</p>
              </div>
            )}
            {!register && step && (
              <div className="editor" aria-label="Step">
                <h3>{step.label || 'Untitled step'}</h3>
                <p className="muted">{step.type}{laneName ? ` · ${laneName}` : ''}{step.sla ? ` · ${step.sla}` : ''}</p>
                {step.type !== 'start' && step.type !== 'end' && step.type !== 'document' && (
                  <ul className="review-raci">
                    {file.roles.map((r) => ({ r, have: lettersFor(step, r.id) })).filter((x) => x.have.length).map(({ r, have }) => <li key={r.id}><b>{r.name}</b> {LETTER_ORDER.filter((l) => have.includes(l)).map((l) => LETTER_NAMES[l]).join(', ')}</li>)}
                    {file.roles.every((r) => !lettersFor(step, r.id).length) && <li className="muted">No one assigned yet</li>}
                  </ul>
                )}
                {step.type === 'document' && (
                  <dl className="review-meta">
                    {([['Responsible', step.record?.responsible], ['Readers', step.record?.readers], ['Editors', step.record?.editors]] as const).map(([k, ids]) => (
                      <div key={k}><dt>{k}</dt><dd>{(ids ?? []).map((id) => roleNames.get(id) ?? id).join(', ') || '—'}</dd></div>
                    ))}
                    <div><dt>Link</dt><dd><LinkText url={step.record?.link ?? ''} /></dd></div>
                  </dl>
                )}
                {step.opens && (
                  <p>{processNames.has(step.opens)
                    ? <button className="btn small" onClick={() => goTo(step.opens!)}><Icon name="external" size={14} /> Open “{processNames.get(step.opens)}”</button>
                    : <span className="muted">This step opens another process, which is not in this copy.</span>}</p>
                )}
                {step.description && <p>{step.description}</p>}
                {step.notes && <p className="muted">{step.notes}</p>}
                {Object.keys(step.metadata ?? {}).length > 0 && (
                  <dl className="review-meta">
                    {Object.entries(step.metadata!).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{typeof v === "string" ? v : JSON.stringify(v)}</dd></div>)}
                  </dl>
                )}
                <CommentThread file={file} target={{ kind: 'step', id: step.id }} list={step.comments ?? []} onEdit={edit} reviewer />
              </div>
            )}
            {!register && link && (
              <div className="editor" aria-label="Link">
                <h3>{stepName(link.source)} → {stepName(link.target)}</h3>
                {(link.label || link.condition) && <p className="muted">{[link.label, link.condition].filter(Boolean).join(' · ')}</p>}
                <CommentThread file={file} target={{ kind: 'link', id: link.id }} list={link.comments ?? []} onEdit={edit} reviewer />
              </div>
            )}
            {!register && <ReviewComments files={files} at={at} selection={selection} onGo={(i, t) => { if (i !== at) setTrail((x) => [...x, at]); setAt(i); setRegister(false); setSelection(t.kind === 'process' ? null : { kind: t.kind, id: t.id }) }} />}
            {!register && <CommentThread file={file} target={{ kind: 'process' }} list={file.comments ?? []} onEdit={edit} heading="Comments on the whole process" reviewer />}
          </div>
        </section>
      </div>
    </div>
  )
}

/** The page that opens when the processes are baked in; null when this is the ordinary app. */
export function ReviewApp() {
  const data = document.getElementById('review-data')?.textContent?.trim()
  if (!data) return null
  let bundle: ReviewBundle
  try {
    bundle = parseBundle(data)
  } catch (e) {
    return <p className="problem" role="alert" style={{ margin: 24 }}>{(e as Error).message}</p>
  }
  return (
    <SettingsProvider>
      <KitProvider>
        <ReactFlowProvider>
          <ReviewShell bundle={bundle} />
        </ReactFlowProvider>
      </KitProvider>
    </SettingsProvider>
  )
}

export const hasReviewData = () => !!document.getElementById('review-data')?.textContent?.trim()
