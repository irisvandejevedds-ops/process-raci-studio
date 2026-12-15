// The swimlane diagram. Built on React Flow; every step has handles on all four sides so that
// links can be dragged from any side, and a link can be dropped on empty space to start a new step there.
import { createContext, forwardRef, memo, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import {
  Background, BackgroundVariant, ConnectionMode, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, useNodesState, useReactFlow,
  type Connection, type Edge, type Node, type NodeChange, type NodeProps, type OnConnectEnd,
} from '@xyflow/react'
import { LABEL_W, bandAt, layout as layoutOf, sides } from '../layout'
import { isRealChange } from '../diff'
import type { Changes } from '../useVersions'
import { NODE_H, NODE_W, layout, needsRaci, type Letter, type Point, type ProcessFile, type Step } from '../model'
import { takesPart } from '../views'
import type { Settings } from '../settings'
import { Icon } from './icons'

export type Selection = { kind: 'step'; id: string } | { kind: 'link'; id: string } | null

/** What a right click landed on. For empty space, `at` is where a new step would go (the canvas position of its top-left corner). */
export type ContextTarget = { kind: 'step'; id: string } | { kind: 'link'; id: string } | { kind: 'pane'; at: Point }

export interface CanvasApi {
  fit(): void
  center(id: string): void
  /** pans only when the step is out of view or near the edge */
  reveal(id: string): void
  /** puts the keyboard focus on the step, so the shortcuts work on it */
  focusStep(id: string): void
}

export interface CanvasProps {
  file: ProcessFile
  /** changes when a different process is opened, so the view is fitted again */
  docKey: string
  selection: Selection
  /** steps selected together (two or more), one of them being `selection` */
  group: string[]
  issues: Map<string, string[]>
  roleNames: Map<string, string>
  /** names of the other processes, by id, for process steps that stand for one */
  processNames?: Map<string, string>
  /** Highlight what these roles take part in and dim the rest. Empty means they take part in nothing here. */
  focusRoles?: string[]
  /** What changed since another version: steps and links are marked, and what was removed is drawn faintly where it was */
  changes?: Changes
  settings: Pick<Settings, 'edgeStyle' | 'snap' | 'minimap' | 'nodeDetail'>
  wide: boolean
  onSelect(sel: Selection): void
  /** Shift or Ctrl click: add the step to the selection, or take it out */
  onToggle(id: string): void
  /** a box drawn with Shift held: the steps inside it */
  onGroup(ids: string[]): void
  onMove(id: string, at: Point): void
  onMoveMany(moves: { id: string; at: Point }[]): void
  /** a right click (or the menu key) on a step, a link or empty space, with the screen position for the menu */
  onContext(target: ContextTarget, screen: { x: number; y: number }): void
  onConnect(source: string, target: string): void
  /** a new step: after `source` when given, placed at the canvas position `at` */
  onCreate(source: string | undefined, at: Point): void
  onAddAfter(id: string): void
  onEditRequest(sel: NonNullable<Selection>): void
}

const Actions = createContext<{ add(id: string): void }>({ add: () => {} })

const SIDES = [['l', Position.Left], ['r', Position.Right], ['t', Position.Top], ['b', Position.Bottom]] as const

interface StepData extends Record<string, unknown> {
  id: string
  label: string
  kind: string
  active: boolean
  /** one of several steps selected together */
  grouped: boolean
  dim: boolean
  issue?: string
  letters?: string
  /** What the role in view may do with this document */
  access?: 'editors' | 'readers'
  detail?: string
  tip: string
  /** how many links and files, and hand-offs to other processes, the step carries */
  clips: number
  hands: number
  /** what happened to the step since the version being compared with */
  change?: 'added' | 'changed' | 'removed'
}

const StepNode = memo(function StepNode({ data }: NodeProps<Node<StepData>>) {
  const actions = useContext(Actions)
  const diamond = data.kind === 'decision'
  const doc = data.kind === 'document'
  return (
    <div className={`step ${data.kind.startsWith('x-') ? 'custom' : data.kind}${data.active ? ' active' : ''}${data.grouped ? ' grouped' : ''}${data.issue ? ' warn' : ''}${data.dim ? ' dim' : ''}${data.change ? ` diff diff-${data.change}` : ''}`} title={data.tip}>
      {diamond && (
        <svg className="shape" viewBox="0 0 136 58" preserveAspectRatio="none" aria-hidden="true">
          <polygon points="68,1.5 134.5,29 68,56.5 1.5,29" />
        </svg>
      )}
      {doc && (
        <svg className="shape" viewBox="0 0 136 58" preserveAspectRatio="none" aria-hidden="true">
          <path d="M1.5 1.5H134.5V48C112 40 90 40 68 48S24 56 1.5 48Z" />
        </svg>
      )}
      {SIDES.map(([id, position]) => <Handle key={id} id={id} type="source" position={position} />)}
      <span className="step-label">{data.label || 'Untitled step'}</span>
      {data.detail && <span className="step-detail">{data.detail}</span>}
      {(data.letters || data.access) && (
        <span className="step-letters" aria-hidden="true">
          {[...(data.letters ?? '')].map((l, i) => <i key={i} className={`badge ${l}`}>{l}</i>)}
          {data.access && <i className="badge access">{data.access === 'editors' ? 'edit' : 'read'}</i>}
        </span>
      )}
      {(data.clips > 0 || data.hands > 0) && (
        <span className="step-marks" aria-hidden="true">
          {data.clips > 0 && <span title={`${data.clips} ${data.clips === 1 ? 'link or file' : 'links and files'}`}><Icon name="link" size={11} />{data.clips}</span>}
          {data.hands > 0 && <span title={`${data.hands} ${data.hands === 1 ? 'hand-off' : 'hand-offs'} to other processes`}><Icon name="external" size={11} />{data.hands}</span>}
        </span>
      )}
      {data.issue && <span className="flag" aria-hidden="true">!</span>}
      {data.change && <span className="diff-badge" aria-hidden="true">{data.change === 'added' ? 'new' : data.change === 'removed' ? 'removed' : 'edited'}</span>}
      {data.active && data.kind !== 'end' && (
        <button className="step-add nodrag nopan" aria-label="Add a step after this one" title="Add a step after this one" onClick={(e) => (e.stopPropagation(), actions.add(data.id))}>+</button>
      )}
    </div>
  )
})

interface LaneData extends Record<string, unknown> { name: string; odd: boolean; color?: string; drop: boolean }

const LaneNode = memo(function LaneNode({ data }: NodeProps<Node<LaneData>>) {
  return (
    <div className={`lane${data.odd ? ' odd' : ''}${data.drop ? ' drop' : ''}`} style={data.color ? ({ '--lane-color': data.color } as React.CSSProperties) : undefined}>
      <span className="lane-name">{data.name}</span>
    </div>
  )
})

// a step that was removed since the version being compared with is drawn with the same component, but is not a step of this process
const nodeTypes = { step: StepNode, ghost: StepNode, lane: LaneNode }

const NAMES: Record<Letter, string> = { R: 'Responsible', A: 'Accountable', C: 'Consulted', I: 'Informed' }
const ORDER: Letter[] = ['R', 'A', 'C', 'I']

const TYPE_NAMES: Record<string, string> = { task: 'task', decision: 'decision', start: 'start', end: 'end', document: 'document', process: 'process' }

function describe(step: Step, roles: Map<string, string>): { detail?: string; tip: string } {
  const parts = ORDER.map((l) => ({ l, names: (step.raci?.[l] ?? []).map((r) => roles.get(r) ?? r) })).filter((p) => p.names.length)
  const tip = [`${step.label || 'Untitled step'} (${TYPE_NAMES[step.type] ?? step.type})`, ...parts.map((p) => `${NAMES[p.l]}: ${p.names.join(', ')}`)].join('\n')
  return { tip, detail: parts.length ? parts.map((p) => `${p.l} ${p.names.join(', ')}`).join('  ') : undefined }
}

function flowGraph(props: CanvasProps, dropLane: number | undefined) {
  const { file, selection, issues, roleNames, processNames, focusRoles, settings, changes } = props
  const L = layout(file)
  const together = props.group.length >= 2
  const selectedStep = selection?.kind === 'step' && !together ? selection.id : undefined
  const lanes: Node[] = L.bands.map((b, i) => ({
    id: `lane:${b.id ?? ''}`,
    type: 'lane',
    position: { x: 0, y: b.y },
    width: L.width,
    height: b.h,
    data: { name: b.name, odd: i % 2 === 1, color: file.lanes?.find((l) => l.id === b.id)?.metadata?.color as string | undefined, drop: dropLane === i } satisfies LaneData,
    draggable: false,
    selectable: false,
    focusable: false,
    zIndex: -1,
    style: { pointerEvents: 'none' },
  }))
  const steps: Node[] = file.nodes.map((s) => {
    const mine = focusRoles ? takesPart(s, focusRoles) : undefined
    const { detail, tip } = describe(s, roleNames)
    const ch = changes?.index.steps.get(s.id)
    const change = ch && isRealChange(ch) ? (ch.kind === 'removed' ? undefined : ch.kind) : undefined
    const data: StepData = {
      id: s.id,
      label: s.label,
      kind: s.type,
      active: s.id === selectedStep,
      grouped: together && props.group.includes(s.id),
      dim: !!focusRoles && !mine,
      issue: issues.get(s.id)?.join('. '),
      letters: mine?.letters.length ? mine.letters.join('') : undefined,
      access: mine?.access,
      detail: s.type === 'process' && s.subprocess?.process ? `↳ ${processNames?.get(s.subprocess.process) ?? s.subprocess.process}` : settings.nodeDetail === 'none' || !needsRaci(s) && !s.raci ? undefined : settings.nodeDetail === 'responsible' ? (s.raci?.R?.length ? `R ${s.raci.R.map((r) => roleNames.get(r) ?? r).join(', ')}` : undefined) : detail,
      tip,
      clips: s.attachments?.length ?? 0,
      hands: s.handoffs?.length ?? 0,
      change,
    }
    if (change && ch) data.tip = `${tip}\n${change === 'added' ? 'New since the version compared with' : `Changed: ${changedWords(ch)}`}`
    return {
      id: s.id,
      type: 'step',
      position: L.at.get(s.id)!,
      width: NODE_W,
      height: NODE_H,
      selected: data.active || data.grouped,
      ariaLabel: `${s.label || 'Untitled step'}, ${s.type}${change ? `, ${change === 'added' ? 'new' : 'changed'}` : ''}`,
      data,
    }
  })
  // what was removed is drawn faintly where it used to be, so a removal can be seen on the diagram
  const ghosts: Node[] = []
  const ghostOf = new Map<string, string>()
  if (changes?.base) {
    const was = layoutOf(changes.base.doc)
    for (const r of changes.index.removedSteps) {
      const rel = was.rel.get(r.id)
      if (!rel) continue
      const lane = file.lanes?.findIndex((l) => l.id === r.step.lane) ?? -1
      const band = L.bands.length ? L.bands[lane >= 0 ? lane : L.bands.length - 1] : undefined
      const at = band ? { x: LABEL_W + rel.x, y: band.y + rel.y } : rel
      const id = `ghost:${r.id}`
      ghostOf.set(r.id, id)
      ghosts.push({
        id,
        type: 'ghost',
        position: at,
        width: NODE_W,
        height: NODE_H,
        draggable: false,
        selectable: false,
        focusable: false,
        connectable: false,
        zIndex: 0,
        ariaLabel: `${r.step.label || 'Untitled step'}, ${r.step.type}, removed`,
        data: { id, label: r.step.label, kind: r.step.type, active: false, grouped: false, dim: false, tip: `${r.step.label || 'Untitled step'} was removed`, clips: 0, hands: 0, change: 'removed' } satisfies StepData,
      })
    }
  }
  const type = settings.edgeStyle === 'bezier' ? 'default' : settings.edgeStyle
  const edges: Edge[] = file.edges.map((e) => {
    const a = L.at.get(e.source)
    const b = L.at.get(e.target)
    const s = a && b ? sides(a, b) : { from: 'r' as const, to: 'l' as const }
    const ch = changes?.index.links.get(e.id)
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: s.from,
      targetHandle: s.to,
      label: e.label ?? e.condition,
      type,
      selected: selection?.kind === 'link' && selection.id === e.id,
      interactionWidth: 28,
      className: ch ? `diff-edge diff-${ch.kind}` : undefined,
      markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
    }
  })
  // links that were removed, between steps that are still there or were removed too
  const pos = new Map<string, { x: number; y: number }>([...L.at, ...ghosts.map((g): [string, { x: number; y: number }] => [g.id, g.position])])
  for (const r of changes?.index.removedLinks ?? []) {
    const source = file.nodes.some((n) => n.id === r.link.source) ? r.link.source : ghostOf.get(r.link.source)
    const target = file.nodes.some((n) => n.id === r.link.target) ? r.link.target : ghostOf.get(r.link.target)
    if (!source || !target) continue
    const a = pos.get(source)
    const b = pos.get(target)
    const s = a && b ? sides(a, b) : { from: 'r' as const, to: 'l' as const }
    edges.push({
      id: `ghost:${r.id}`,
      source,
      target,
      sourceHandle: s.from,
      targetHandle: s.to,
      label: r.link.label ?? r.link.condition,
      type,
      selectable: false,
      focusable: false,
      interactionWidth: 0,
      className: 'diff-edge diff-removed',
      markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
    })
  }
  return { L, nodes: [...lanes, ...ghosts, ...steps], edges }
}

/** "name, lane and who is Responsible": what about a step changed, in a few words. */
function changedWords(c: { fields: { field: string }[]; raci: unknown[]; items: { list: string }[] }): string {
  const words = new Set<string>()
  for (const f of c.fields) words.add(f.field === 'label' ? 'name' : f.field === 'sla' ? 'time limit' : f.field)
  if (c.raci.length) words.add('who is involved')
  for (const i of c.items) words.add(i.list === 'attachments' ? 'links and files' : i.list === 'handoffs' ? 'hand-offs' : i.list === 'access' ? 'who may edit or read' : 'the process it stands for')
  const list = [...words]
  return list.length ? list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : 'other details'
}

const MINIMAP_COLOR: Record<string, string> = { start: '#2f9e6a', end: '#8a6d3b', decision: '#c58b1a', task: '#6b8caf', document: '#8a6bb0', process: '#2f8f8f' }

export const Canvas = forwardRef<CanvasApi, CanvasProps>(function Canvas(props, ref) {
  const { file, docKey, wide, settings } = props
  const flow = useReactFlow()
  const box = useRef<HTMLDivElement>(null)
  const [dropLane, setDropLane] = useState<number>()
  const [connecting, setConnecting] = useState(false)
  const graph = useMemo(
    () => flowGraph(props, dropLane),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [file, props.selection, props.group, props.issues, props.roleNames, props.processNames, props.focusRoles, props.changes, settings.edgeStyle, settings.nodeDetail, dropLane],
  )
  const [nodes, setNodes, onNodesChange] = useNodesState(graph.nodes)
  useEffect(() => {
    // keep React Flow's own measurements while the file changes underneath
    setNodes((old) => graph.nodes.map((n) => ({ ...old.find((o) => o.id === n.id), ...n })))
  }, [graph, setNodes])

  const start = useCallback(() => {
    const el = box.current
    const w = el?.clientWidth ?? 800
    const h = el?.clientHeight ?? 500
    if (!wide) {
      // on a phone keep the labels readable and let the person pan
      const zoom = Math.min(0.7, Math.max(0.5, (h - 16) / Math.max(graph.L.height, 1)))
      flow.setViewport({ x: 6, y: 8, zoom })
      return
    }
    const fit = Math.min((w - 32) / Math.max(graph.L.width, 1), (h - 32) / Math.max(graph.L.height, 1))
    // fit everything when that is still readable; otherwise show the start at a readable size and let the person pan
    if (fit >= 0.62) flow.fitView({ padding: 0.06, maxZoom: 1.1 })
    else flow.setViewport({ x: 16, y: Math.max(16, (h - graph.L.height * 0.8) / 2), zoom: 0.8 })
  }, [flow, wide, graph.L.height, graph.L.width])

  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const t = setTimeout(start, 80)
    return () => clearTimeout(t)
    // only when another process is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey])

  useImperativeHandle(ref, () => {
    const center = (id: string) => {
      const at = graph.L.at.get(id)
      if (!at) return
      flow.setCenter(at.x + NODE_W / 2, at.y + NODE_H / 2, { zoom: Math.max(flow.getZoom(), 0.8), duration: 300 })
    }
    return {
      fit: () => flow.fitView({ padding: 0.06, maxZoom: 1.1, duration: 250 }),
      center,
      reveal: (id) => {
        const at = graph.L.at.get(id)
        const el = box.current
        if (!at || !el) return
        const { x, y, zoom } = flow.getViewport()
        const m = 28
        const left = at.x * zoom + x
        const top = at.y * zoom + y
        if (left < m || top < m || left + NODE_W * zoom > el.clientWidth - m || top + NODE_H * zoom > el.clientHeight - m) center(id)
      },
      focusStep: (id) => {
        const node = [...(box.current?.querySelectorAll<HTMLElement>('.react-flow__node-step') ?? [])].find((n) => n.dataset.id === id)
        if (node) node.focus({ preventScroll: true })
        else (document.activeElement as HTMLElement | null)?.blur()
      },
    }
  }, [flow, graph.L])

  // Selection is the app's to decide. React Flow only reports it for the keyboard (Enter or Space on a focused step), so a
  // click with Shift or Ctrl held, or a box being drawn, is read from the pointer instead and not from its selection changes.
  const modifier = useRef(false)
  const drawing = useRef<Record<string, boolean> | null>(null)
  const changes = (list: NodeChange[]) => {
    onNodesChange(list)
    for (const c of list) {
      if (c.type !== 'select' || c.id.startsWith('lane:') || c.id.startsWith('ghost:')) continue
      if (drawing.current) drawing.current[c.id] = c.selected
      else if (c.selected && !modifier.current) props.onSelect({ kind: 'step', id: c.id })
    }
  }

  const drop: OnConnectEnd = (event, state) => {
    setConnecting(false)
    // a link let go over empty space starts a new step there
    if (state.isValid || !state.fromNode) return
    const e = event as MouseEvent & TouchEvent
    const point = 'changedTouches' in e && e.changedTouches?.length ? e.changedTouches[0] : (e as MouseEvent)
    const target = (event.target as HTMLElement | null)?.closest?.('.react-flow__node')
    if (target) return
    const at = flow.screenToFlowPosition({ x: point.clientX, y: point.clientY })
    props.onCreate(state.fromNode.id, { x: at.x - NODE_W / 2, y: at.y - NODE_H / 2 })
  }

  const actions = useMemo(() => ({ add: props.onAddAfter }), [props.onAddAfter])

  return (
    <Actions.Provider value={actions}>
      <div
        className={`canvas${connecting ? ' connecting' : ''}`}
        ref={box}
        onPointerDownCapture={(e) => {
          modifier.current = e.shiftKey || e.ctrlKey || e.metaKey
        }}
        onKeyDownCapture={(e) => {
          modifier.current = false
          // arrow keys are for walking through the process (handled by the app), not for nudging a step
          if (e.key.startsWith('Arrow') && (e.target as HTMLElement).closest?.('.react-flow__node')) e.stopPropagation()
        }}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).classList.contains('react-flow__pane')) return
          const at = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })
          props.onCreate(undefined, { x: at.x - NODE_W / 2, y: at.y - NODE_H / 2 })
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={graph.edges}
          nodeTypes={nodeTypes}
          onNodesChange={changes}
          onNodeClick={(e, n) => {
            if (n.type !== 'step') return
            if (e.shiftKey || e.ctrlKey || e.metaKey) props.onToggle(n.id)
            else props.onSelect({ kind: 'step', id: n.id })
          }}
          onNodeDoubleClick={(_, n) => n.type === 'step' && props.onEditRequest({ kind: 'step', id: n.id })}
          onNodeContextMenu={(e, n) => {
            if (n.type !== 'step') return
            e.preventDefault()
            props.onContext({ kind: 'step', id: n.id }, { x: e.clientX, y: e.clientY })
          }}
          onEdgeContextMenu={(e, edge) => {
            e.preventDefault()
            if (edge.id.startsWith('ghost:')) return
            props.onContext({ kind: 'link', id: edge.id }, { x: e.clientX, y: e.clientY })
          }}
          onPaneContextMenu={(e) => {
            e.preventDefault()
            const at = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })
            props.onContext({ kind: 'pane', at: { x: at.x - NODE_W / 2, y: at.y - NODE_H / 2 } }, { x: e.clientX, y: e.clientY })
          }}
          onEdgeClick={(_, e) => !e.id.startsWith('ghost:') && props.onSelect({ kind: 'link', id: e.id })}
          onEdgeDoubleClick={(_, e) => !e.id.startsWith('ghost:') && props.onEditRequest({ kind: 'link', id: e.id })}
          onPaneClick={() => props.onSelect(null)}
          onNodeDrag={(_, n) => {
            const band = bandAt(graph.L, n.position.y + NODE_H / 2)
            setDropLane(band?.index)
          }}
          onNodeDragStop={(_, n, dragged) => {
            setDropLane(undefined)
            const steps = dragged.filter((d) => d.type === 'step')
            if (steps.length > 1) props.onMoveMany(steps.map((d) => ({ id: d.id, at: d.position })))
            else props.onMove(n.id, n.position)
          }}
          onSelectionStart={() => {
            drawing.current = {}
          }}
          onSelectionEnd={() => {
            const picked = Object.entries(drawing.current ?? {}).filter(([, on]) => on).map(([id]) => id)
            drawing.current = null
            props.onGroup(picked)
          }}
          onInit={start}
          onConnect={(c: Connection) => c.source && c.target && props.onConnect(c.source, c.target)}
          onConnectStart={() => setConnecting(true)}
          onConnectEnd={drop}
          connectionMode={ConnectionMode.Loose}
          connectionRadius={34}
          nodesConnectable
          snapToGrid={settings.snap}
          snapGrid={[8, 8]}
          zoomOnDoubleClick={false}
          deleteKeyCode={null}
          multiSelectionKeyCode={null}
          selectNodesOnDrag={false}
          nodeDragThreshold={4}
          minZoom={0.25}
          maxZoom={1.8}
        >
          <Background variant={BackgroundVariant.Dots} gap={24} size={1.2} />
          <Controls showInteractive={false} position={wide ? 'bottom-left' : 'top-right'} />
          {settings.minimap && wide && <MiniMap pannable zoomable position="bottom-right" nodeColor={(n) => (n.type === 'lane' ? 'transparent' : MINIMAP_COLOR[(n.data as StepData).kind] ?? '#6b8caf')} maskColor="rgba(120,130,140,.18)" />}
        </ReactFlow>
      </div>
    </Actions.Provider>
  )
})

