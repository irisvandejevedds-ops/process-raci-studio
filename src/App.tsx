import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background, Controls, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider,
  useNodesState, useReactFlow,
  type Connection, type Edge, type Node, type NodeChange, type NodeProps,
} from '@xyflow/react'
import sample from './sample.raci.json'
import {
  LABEL_W, LANE_H, LETTERS, NODE_H, NODE_W,
  STEP_TYPES, addLink, addStep, bands, changeLane, parseProcess, deleteLink, deleteStep, lettersFor, setLinkLabel, moveStep, nextLetters, placements, setLetters, updateStep, warnings,
  type Letter, type ProcessFile, type Step,
} from './model'

const SAMPLE = sample as ProcessFile
const NAMES: Record<Letter, string> = { R: 'Responsible', A: 'Accountable', C: 'Consulted', I: 'Informed' }
const ORDER: Letter[] = ['R', 'A', 'C', 'I']
const hasRaci = (s: Step) => s.type === 'task' || !!s.raci

type StepData = { label: string; kind: string; active: boolean; warn?: string }

const StepNode = memo(({ data }: NodeProps<Node<StepData>>) => (
  <div className={`step ${data.kind}${data.active ? ' active' : ''}${data.warn ? ' warn' : ''}`}>
    <Handle type="target" position={Position.Left} id="l" />
    <Handle type="source" position={Position.Right} id="r" />
    <Handle type="source" position={Position.Top} id="ts" />
    <Handle type="target" position={Position.Top} id="tt" />
    <span className="step-label">{data.label || 'Untitled step'}</span>
    {data.warn && <span className="flag" title={data.warn}>!</span>}
  </div>
))

const LaneNode = memo(({ data }: NodeProps<Node<{ name: string; odd: boolean }>>) => (
  <div className={`lane${data.odd ? ' odd' : ''}`}>
    <span>{data.name}</span>
  </div>
))

const nodeTypes = { step: StepNode, lane: LaneNode }

function useWide() {
  const query = '(min-width: 860px)'
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}

function toFlow(file: ProcessFile, selected: string | null, flags: Map<string, string[]>) {
  const at = placements(file)
  const width = Math.max(600, ...[...at.values()].map((p) => p.x + NODE_W + 40))
  const lanes: Node[] = bands(file).map((b, i) => ({
    id: `lane:${b.id ?? ''}`,
    type: 'lane',
    position: { x: 0, y: b.y },
    width,
    height: LANE_H,
    data: { name: b.name, odd: i % 2 === 1 },
    draggable: false,
    selectable: false,
    focusable: false,
    zIndex: -1,
    style: { pointerEvents: 'none' },
  }))
  const steps: Node[] = file.nodes.map((s) => ({
    id: s.id,
    type: 'step',
    position: at.get(s.id)!,
    width: NODE_W,
    height: NODE_H,
    ariaLabel: `${s.label}, ${s.type}`,
    data: { label: s.label, kind: s.type, active: s.id === selected, warn: flags.get(s.id)?.join('. ') },
  }))
  const edges: Edge[] = file.edges.map((e) => {
    const back = (at.get(e.target)?.x ?? 0) <= (at.get(e.source)?.x ?? 0)
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.label ?? e.condition,
      type: 'smoothstep',
      sourceHandle: back ? 'ts' : 'r',
      targetHandle: back ? 'tt' : 'l',
      markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
    }
  })
  return { nodes: [...lanes, ...steps], edges }
}

function Matrix(props: {
  file: ProcessFile
  selected: string | null
  flags: Map<string, string[]>
  onPick: (id: string) => void
  onEdit: () => void
  onCycle: (step: string, role: string) => void
}) {
  const { file, selected, flags } = props
  useEffect(() => {
    if (selected) document.getElementById(`row-${selected}`)?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  return (
    <div className="scroll">
      <table className="matrix">
        <thead>
          <tr>
            <th scope="col">Step</th>
            {file.roles.map((r) => <th scope="col" key={r.id}>{r.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {file.nodes.filter(hasRaci).map((s) => (
            <tr key={s.id} id={`row-${s.id}`} className={s.id === selected ? 'sel' : ''}>
              <th scope="row">
                <button className="name" onClick={() => props.onPick(s.id)}>{s.label || 'Untitled step'}</button>
                {flags.has(s.id) && <span className="problem">{flags.get(s.id)!.join(', ')}</span>}
                {s.id === selected && <button className="link" onClick={props.onEdit}>Edit step</button>}
              </th>
              {file.roles.map((r) => {
                const letters = lettersFor(s, r.id)
                return (
                  <td key={r.id}>
                    <button
                      className="cell"
                      aria-label={`${r.name} on ${s.label}: ${letters.map((l) => NAMES[l]).join(' and ') || 'none'}. Change`}
                      onClick={() => props.onCycle(s.id, r.id)}
                    >
                      {letters.length ? letters.map((l) => <span className={`badge ${l}`} key={l}>{l}</span>) : <span className="none">·</span>}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="key">
        {ORDER.map((l) => <span key={l}><span className={`badge ${l}`}>{l}</span>{NAMES[l]}</span>)}
      </p>
      <p className="hint">Tap a cell to change it. Tap a step name to find it on the diagram.</p>
    </div>
  )
}

function Editor(props: {
  file: ProcessFile
  step: Step
  problems?: string[]
  onChange: (next: ProcessFile) => void
  onDelete: () => void
  onClose: () => void
}) {
  const { file, step } = props
  const label = (id: string) => file.nodes.find((n) => n.id === id)?.label || id
  const links = file.edges.filter((e) => e.source === step.id || e.target === step.id)
  const change = (f: (s: Step) => Step) => props.onChange(updateStep(file, step.id, f))
  const text = (key: 'description' | 'sla' | 'notes', value: string) => change((s) => ({ ...s, [key]: value || undefined }))
  const toggle = (role: string, l: Letter) => {
    const now = lettersFor(step, role)
    change((s) => setLetters(s, role, now.includes(l) ? now.filter((x) => x !== l) : [...now, l]))
  }
  return (
    <aside className="editor" aria-label="Step details">
      <div className="editor-head">
        <span className="type">{step.type}</span>
        <button onClick={props.onClose}>Close</button>
      </div>
      <label>Step name
        <input id="f-label" value={step.label} onChange={(e) => change((s) => ({ ...s, label: e.target.value }))} />
      </label>
      {props.problems && <p className="problem">{props.problems.join('. ')}</p>}
      {step.type !== 'start' && step.type !== 'end' && (
        <fieldset>
          <legend>RACI</legend>
          {file.roles.map((r) => (
            <div className="raci-row" key={r.id}>
              <span>{r.name}</span>
              {ORDER.map((l) => {
                const on = lettersFor(step, r.id).includes(l)
                return (
                  <button key={l} className={`toggle ${l}`} aria-pressed={on} aria-label={`${r.name} ${NAMES[l]}`} onClick={() => toggle(r.id, l)}>{l}</button>
                )
              })}
            </div>
          ))}
        </fieldset>
      )}
      {!!file.lanes?.length && (
        <label>Lane
          <select id="f-lane" value={step.lane ?? ''} onChange={(e) => props.onChange(changeLane(file, step.id, e.target.value || undefined))}>
            {file.lanes.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            <option value="">No lane</option>
          </select>
        </label>
      )}
      <label>Description
        <textarea id="f-description" rows={2} value={step.description ?? ''} onChange={(e) => text('description', e.target.value)} />
      </label>
      <label>SLA
        <input id="f-sla" value={step.sla ?? ''} onChange={(e) => text('sla', e.target.value)} />
      </label>
      <label>Notes
        <textarea id="f-notes" rows={2} value={step.notes ?? ''} onChange={(e) => text('notes', e.target.value)} />
      </label>
      <fieldset>
        <legend>Links</legend>
        {links.length === 0 && <p className="hint">No links. Drag from a step's edge handle to another step to add one.</p>}
        {links.map((e) => (
          <div className="raci-row" key={e.id}>
            <span>{e.source === step.id ? `to ${label(e.target)}` : `from ${label(e.source)}`}</span>
            {e.source === step.id && (
              <input aria-label={`Label for link to ${label(e.target)}`} placeholder="Label" value={e.label ?? ''} onChange={(ev) => props.onChange(setLinkLabel(file, e.id, ev.target.value))} />
            )}
            <button aria-label={`Delete link ${e.source === step.id ? 'to' : 'from'} ${label(e.source === step.id ? e.target : e.source)}`} onClick={() => props.onChange(deleteLink(file, e.id))}>Delete</button>
          </div>
        ))}
      </fieldset>
      <button className="danger" onClick={props.onDelete}>Delete step</button>
      {step.metadata && (
        <dl>
          {Object.entries(step.metadata).map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{typeof v === 'string' ? v : JSON.stringify(v)}</dd></div>
          ))}
        </dl>
      )}
    </aside>
  )
}

function JsonView({ file }: { file: ProcessFile }) {
  const text = JSON.stringify(file, null, 2)
  const [status, setStatus] = useState('Copy JSON')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('Copied')
    } catch {
      setStatus('Copy blocked: select the text instead')
    }
    setTimeout(() => setStatus('Copy JSON'), 2500)
  }
  return (
    <div className="scroll json">
      <button onClick={copy}>{status}</button>
      <pre>{text}</pre>
    </div>
  )
}

function Studio() {
  const [file, setFile] = useState(SAMPLE)
  const [source, setSource] = useState('Sample process')
  const [notice, setNotice] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState<'matrix' | 'json'>('matrix')
  const [panel, setPanel] = useState(true)
  const wide = useWide()
  const flow = useReactFlow()
  const canvas = useRef<HTMLDivElement>(null)

  const flags = useMemo(() => warnings(file), [file])
  const derived = useMemo(() => toFlow(file, selected, flags), [file, selected, flags])
  const [nodes, setNodes, onNodesChange] = useNodesState(derived.nodes)
  useEffect(() => {
    // keep React Flow's measurements when the file changes
    setNodes((old) => derived.nodes.map((n) => ({ ...old.find((o) => o.id === n.id), ...n })))
  }, [derived, setNodes])

  const step = file.nodes.find((s) => s.id === selected)
  const close = () => setEditing(false)

  const centre = useCallback((id: string, besideEditor: boolean) => {
    const p = placements(file).get(id)
    if (!p) return
    const zoom = Math.max(flow.getZoom(), 0.75)
    const shift = besideEditor ? 160 / zoom : 0
    flow.setCenter(p.x + NODE_W / 2 + shift, p.y + NODE_H / 2, { zoom, duration: 300 })
  }, [file, flow])

  const open = (id: string) => {
    setSelected(id)
    setEditing(true)
    const p = placements(file).get(id)
    const box = canvas.current?.getBoundingClientRect()
    // on a wide screen the editor covers the right edge of the diagram
    if (wide && p && box && flow.flowToScreenPosition({ x: p.x + NODE_W, y: p.y }).x > box.right - 340) centre(id, true)
  }

  const changes = (list: NodeChange[]) => {
    onNodesChange(list)
    for (const c of list) if (c.type === 'select' && c.selected) open(c.id)
  }

  const add = (type: string) => {
    const made = addStep(file, type, step?.lane)
    setFile(made.file)
    setSelected(made.id)
    setEditing(true)
  }
  const remove = (id: string) => {
    setFile((f) => deleteStep(f, id))
    setSelected(null)
    setEditing(false)
  }
  const load = (next: ProcessFile, name: string) => {
    setFile(next)
    setSource(name)
    setSelected(null)
    setEditing(false)
    setNotice('')
    setTimeout(() => flow.fitView({ padding: 0.06, maxZoom: 1.1 }), 50)
  }
  const openFile = async (f: File | undefined) => {
    if (!f) return
    try {
      load(parseProcess(await f.text()), f.name)
    } catch (e) {
      setNotice(`Could not open ${f.name}: ${(e as Error).message}`)
    }
  }
  const save = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2) + '\n'], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = source.endsWith('.json') ? source : `${file.id}.raci.json`
    a.click()
    URL.revokeObjectURL(url)
  }
  const connect = (c: Connection) => setFile((f) => addLink(f, c.source, c.target))

  const start = () => {
    if (wide) {
      flow.fitView({ padding: 0.06, maxZoom: 1.1 })
      return
    }
    // on a phone, keep labels readable and let the person pan
    const height = canvas.current?.clientHeight ?? 400
    const zoom = Math.min(0.7, Math.max(0.55, (height - 16) / (bands(file).length * LANE_H || 400)))
    flow.setViewport({ x: 6, y: 8, zoom })
  }

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setEditing(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])

  return (
    <div className={`app${panel ? '' : ' no-panel'}`}>
      <header className="bar">
        <div className="title">
          <h1>{file.name ?? file.id}</h1>
          <p>
            {source} ·{' '}
            {flags.size ? <b className="problem">{flags.size} {flags.size === 1 ? 'step' : 'steps'} to check</b> : 'no RACI issues'}
          </p>
        </div>
        <nav>
          <div className="tabs" role="group" aria-label="Panel view">
            <button aria-pressed={tab === 'matrix'} onClick={() => { setTab('matrix'); setPanel(true); setEditing(false) }}>RACI</button>
            <button aria-pressed={tab === 'json'} onClick={() => { setTab('json'); setPanel(true); setEditing(false) }}>JSON</button>
          </div>
          <select aria-label="Add a step" value="" onChange={(e) => e.target.value && add(e.target.value)}>
            <option value="">Add step…</option>
            {STEP_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <button onClick={() => picker.current?.click()}>Open</button>
          <button onClick={save}>Save</button>
          <input ref={picker} type="file" accept=".json,application/json" hidden aria-label="Open process file" onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = '' }} />
          <button onClick={() => load(SAMPLE, 'Sample process')}>Reset</button>
          <button className="wide-only" onClick={() => setPanel(!panel)}>{panel ? 'Hide panel' : 'Show panel'}</button>
        </nav>
      </header>
      {notice && <p className="problem notice" role="alert">{notice} <button onClick={() => setNotice('')}>Dismiss</button></p>}
      <main>
        <div className="canvas" ref={canvas}>
          <ReactFlow
            nodes={nodes}
            edges={derived.edges}
            nodeTypes={nodeTypes}
            onNodesChange={changes}
            onNodeClick={(_, n) => n.type === 'step' && open(n.id)}
            onNodeDragStop={(_, n) => setFile((f) => moveStep(f, n.id, n.position))}
            onPaneClick={() => { setSelected(null); setEditing(false) }}
            onInit={start}
            nodesConnectable
            onConnect={connect}
            onNodesDelete={(list) => { setFile((f) => list.reduce((acc, n) => deleteStep(acc, n.id), f)); setSelected(null); setEditing(false) }}
            onEdgesDelete={(list) => setFile((f) => list.reduce((acc, e) => deleteLink(acc, e.id), f))}
            selectNodesOnDrag={false}
            nodeDragThreshold={6}
            deleteKeyCode={['Backspace', 'Delete']}
            minZoom={0.3}
            maxZoom={1.6}
          >
            <Background gap={24} />
            <Controls showInteractive={false} position={wide ? 'bottom-left' : 'top-right'} />
          </ReactFlow>
        </div>
        <section className="panel" aria-label={tab === 'matrix' ? 'RACI matrix' : 'Process JSON'}>
          {tab === 'matrix' ? (
            <Matrix
              file={file}
              selected={selected}
              flags={flags}
              onPick={(id) => { setSelected(id); centre(id, wide && editing) }}
              onEdit={() => selected && open(selected)}
              onCycle={(id, role) => {
                setSelected(id)
                setFile((f) => updateStep(f, id, (s) => setLetters(s, role, nextLetters(lettersFor(s, role)))))
              }}
            />
          ) : <JsonView file={file} />}
        </section>
        {editing && step && <Editor file={file} step={step} problems={flags.get(step.id)} onChange={setFile} onDelete={() => remove(step.id)} onClose={close} />}
      </main>
    </div>
  )
}

export default function App() {
  return (
    <ReactFlowProvider>
      <Studio />
    </ReactFlowProvider>
  )
}
