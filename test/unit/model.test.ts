import { test } from 'node:test'
import assert from 'node:assert/strict'
import sample from '../../src/sample.raci.json'
import {
  addLane, addLink, addRole, addStep, changeLane, deleteLane, deleteLink, deleteRole, deleteStep, duplicateStep, flowOrder,
  integrity, lettersFor, moveLane, moveStep, nextLetters, parseProcess, regroup, reverseLink, serialize, setLaneColor,
  setLetters, slug, tally, tidy, toggleLetter, uniqueId, updateLane, updateLink, updateRole, layout, NODE_H, NODE_W,
  type ProcessFile,
} from '../../src/model'

const base = () => structuredClone(sample) as ProcessFile

test('slug always matches the id pattern', () => {
  assert.equal(slug('Check invoice'), 'check-invoice')
  assert.equal(slug('  Ünïcode & Symbols!! '), 'unicode-symbols')
  assert.equal(slug('123 go', 'step'), 'step-123-go')
  assert.equal(slug('???', 'role'), 'role')
  assert.equal(uniqueId(['a', 'a-2'], 'a'), 'a-3')
})

test('the sample is valid and has no integrity problems', () => {
  assert.deepEqual(integrity(base()), [])
  assert.doesNotThrow(() => parseProcess(JSON.stringify(base())))
})

test('parseProcess explains what is wrong', () => {
  assert.throws(() => parseProcess('nope'), /Not valid JSON/)
  assert.throws(() => parseProcess('[]'), /Not a process file/)
  assert.throws(() => parseProcess('{"schemaVersion":2}'), /Unsupported schemaVersion/)
  const bad = base()
  bad.edges[0].target = 'ghost'
  assert.throws(() => parseProcess(JSON.stringify(bad)), /ghost/)
  const dupe = base()
  dupe.nodes.push({ ...dupe.nodes[0] })
  assert.throws(() => parseProcess(JSON.stringify(dupe)), /Duplicate step id/)
  const badId = base()
  badId.nodes[0].id = 'has space'
  assert.throws(() => parseProcess(JSON.stringify(badId)), /id of letters/)
  const badType = base() as unknown as { nodes: { type: string }[] }
  badType.nodes[0].type = 'blob'
  assert.throws(() => parseProcess(JSON.stringify(badType)), /unknown type/)
  const role = base()
  role.nodes[1].raci = { R: ['nobody'] }
  assert.throws(() => parseProcess(JSON.stringify(role)), /missing role "nobody"/)
})

test('serialize keeps a stable key order and round-trips', () => {
  const f = base()
  const shuffled = { ...f, nodes: f.nodes.map((n) => ({ raci: n.raci, label: n.label, type: n.type, id: n.id, position: n.position })) }
  const text = serialize(shuffled as ProcessFile)
  assert.ok(text.endsWith('}\n'))
  const first = JSON.parse(text).nodes[1]
  assert.deepEqual(Object.keys(first).slice(0, 3), ['id', 'type', 'label'])
  assert.deepEqual(Object.keys(first.raci), ['R', 'A'])
  assert.deepEqual(JSON.parse(serialize(parseProcess(text))), JSON.parse(text))
})

test('layout gives every step a place and lanes grow to fit stacked steps', () => {
  const f = base()
  const L = layout(f)
  assert.equal(L.bands.length, 3)
  assert.equal(L.at.size, f.nodes.length)
  const bare = { ...f, nodes: f.nodes.map((n) => ({ ...n, position: undefined })) }
  const b = layout(bare)
  const cols = new Set([...b.at.values()].map((p) => p.x))
  assert.equal(cols.size, 6, 'six steps in a chain use six columns')
  // two branches in the same lane and column stack, and the lane gets taller
  const stacked: ProcessFile = {
    ...bare,
    nodes: [...bare.nodes, { id: 'extra', type: 'task', label: 'Extra', lane: 'fin' }],
    edges: [...bare.edges, { id: 'x1', source: 'received', target: 'extra' }],
  }
  const s = layout(stacked)
  assert.ok(s.at.get('extra')!.y !== s.at.get('check')!.y)
  assert.ok(s.bands[0].h >= 140)
  assert.ok(s.bands[0].h >= s.rel.get('extra')!.y + NODE_H)
})

test('moveStep writes lane and lane-relative position', () => {
  const f = base()
  const L = layout(f)
  const abs = L.at.get('check')!
  const down = moveStep(f, 'check', { x: abs.x + 3, y: L.bands[1].y + 30 })
  const step = down.nodes.find((n) => n.id === 'check')!
  assert.equal(step.lane, 'legal')
  assert.ok(step.position!.y >= 4 && step.position!.y <= L.bands[1].h - NODE_H)
  const lanes = base()
  delete lanes.lanes
  const free = moveStep(lanes, 'check', { x: 10.4, y: 20.6 })
  assert.deepEqual(free.nodes.find((n) => n.id === 'check')!.position, { x: 10, y: 21 })
})

test('addStep after a step links it and avoids overlaps', () => {
  const f = base()
  const { file, id } = addStep(f, { after: 'check' })
  const step = file.nodes.find((n) => n.id === id)!
  assert.equal(step.lane, 'fin')
  assert.ok(file.edges.some((e) => e.source === 'check' && e.target === id))
  const again = addStep(file, { after: 'check' })
  const a = layout(again.file).at
  const p = a.get(again.id)!
  const q = a.get(id)!
  assert.ok(Math.abs(p.x - q.x) >= NODE_W || Math.abs(p.y - q.y) >= NODE_H, 'new step does not sit on the previous one')
  assert.notEqual(again.id, id)
  assert.deepEqual(integrity(again.file), [])
  const end = addStep(f, { after: 'done' })
  assert.equal(end.file.edges.length, f.edges.length, 'nothing follows an end step')
})

test('duplicate, delete, lane change', () => {
  const f = base()
  const d = duplicateStep(f, 'check')
  assert.equal(d.file.nodes.length, f.nodes.length + 1)
  assert.equal(d.file.nodes.find((n) => n.id === d.id)!.raci!.R![0], 'clerk')
  const del = deleteStep(f, 'check')
  assert.ok(!del.edges.some((e) => e.source === 'check' || e.target === 'check'))
  const lane = changeLane(f, 'check', 'erp')
  assert.equal(lane.nodes.find((n) => n.id === 'check')!.lane, 'erp')
})

test('links: add, label, reverse, delete, no duplicates', () => {
  let f = base()
  const before = f.edges.length
  f = addLink(f, 'received', 'done')
  assert.equal(f.edges.length, before + 1)
  assert.equal(addLink(f, 'received', 'done'), f)
  assert.equal(addLink(f, 'received', 'received'), f)
  assert.equal(addLink(f, 'received', 'ghost'), f)
  const id = f.edges[f.edges.length - 1].id
  f = updateLink(f, id, { label: 'Skip' })
  assert.equal(f.edges.find((e) => e.id === id)!.label, 'Skip')
  f = updateLink(f, id, { label: '' })
  assert.ok(!('label' in f.edges.find((e) => e.id === id)!))
  f = reverseLink(f, id)
  assert.equal(f.edges.find((e) => e.id === id)!.source, 'done')
  f = deleteLink(f, id)
  assert.equal(f.edges.length, before)
})

test('RACI letters', () => {
  const f = base()
  const s = f.nodes.find((n) => n.id === 'check')!
  assert.deepEqual(lettersFor(s, 'clerk'), ['R'])
  assert.deepEqual(lettersFor(setLetters(s, 'clerk', ['A', 'R']), 'clerk'), ['A', 'R'])
  assert.equal(setLetters(setLetters(s, 'clerk', []), 'mgr', []).raci, undefined)
  assert.deepEqual(nextLetters([]), ['R'])
  assert.deepEqual(nextLetters(['R']), ['A'])
  assert.deepEqual(nextLetters(['R', 'A']), ['C'], 'order does not matter')
  assert.deepEqual(nextLetters(['I']), [])
  assert.deepEqual(lettersFor(toggleLetter(s, 'counsel', 'C'), 'counsel'), ['C'])
  const t = tally(f)
  assert.equal(t.get('mgr')!.A, 2)
  assert.equal(t.get('clerk')!.R, 2)
})

test('roles: add, rename, delete cleans every reference', () => {
  const f = base()
  const added = addRole(f, 'Auditor', 'Finance')
  assert.equal(added.id, 'auditor')
  assert.equal(addRole(added.file, 'Auditor').id, 'auditor-2')
  const renamed = updateRole(added.file, 'auditor', { name: 'Internal auditor', department: '' })
  assert.equal(renamed.roles.find((r) => r.id === 'auditor')!.department, undefined)
  const gone = deleteRole(f, 'mgr')
  assert.deepEqual(integrity(gone), [])
  assert.ok(!gone.roles.some((r) => r.id === 'mgr'))
  assert.equal(gone.nodes.find((n) => n.id === 'check')!.raci!.A, undefined)
  assert.ok(!gone.lanes!.find((l) => l.id === 'fin')!.roles!.includes('mgr'))
})

test('lanes: add first lane, rename, color, move, delete', () => {
  const none = base()
  delete none.lanes
  none.nodes.forEach((n) => delete n.lane)
  const first = addLane(none, 'Everyone')
  assert.equal(first.file.lanes!.length, 1)
  assert.ok(first.file.nodes.every((n) => n.lane === first.id))
  assert.deepEqual(integrity(first.file), [])

  let f = base()
  f = updateLane(f, 'erp', { name: 'Systems' })
  assert.equal(f.lanes!.find((l) => l.id === 'erp')!.name, 'Systems')
  f = setLaneColor(f, 'erp', '#336699')
  assert.equal(f.lanes!.find((l) => l.id === 'erp')!.metadata!.color, '#336699')
  f = setLaneColor(f, 'erp', undefined)
  assert.equal(f.lanes!.find((l) => l.id === 'erp')!.metadata, undefined)
  f = moveLane(f, 'erp', -1)
  assert.deepEqual(f.lanes!.map((l) => l.id), ['fin', 'erp', 'legal'])
  assert.equal(moveLane(f, 'fin', -1), f, 'cannot move past the top')
  const removed = deleteLane(f, 'legal', 'fin')
  assert.equal(removed.nodes.find((n) => n.id === 'terms')!.lane, 'fin')
  assert.deepEqual(integrity(removed), [])
  const orphan = deleteLane(f, 'legal')
  assert.equal(orphan.nodes.find((n) => n.id === 'terms')!.lane, undefined)
  let only = base()
  for (const id of ['fin', 'legal', 'erp']) only = deleteLane(only, id)
  assert.equal(only.lanes, undefined)
  assert.ok(only.nodes.every((n) => n.lane === undefined && n.position))
})

test('tidy writes a position for every step and removes overlaps', () => {
  const f = tidy(base())
  assert.ok(f.nodes.every((n) => n.position))
  const L = layout(f)
  const pts = [...L.at.values()]
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    assert.ok(Math.abs(pts[i].x - pts[j].x) >= NODE_W || Math.abs(pts[i].y - pts[j].y) >= NODE_H, 'no two steps overlap')
  }
})

test('regroup builds lanes from roles or departments', () => {
  const f = base()
  const byRole = regroup(f, 'role')
  assert.deepEqual(byRole.lanes!.map((l) => l.name).sort(), ['AP Clerk', 'Counsel', 'Manager'].sort().filter((n) => byRole.lanes!.some((l) => l.name === n)))
  assert.ok(byRole.nodes.every((n) => byRole.lanes!.some((l) => l.id === n.lane)))
  assert.deepEqual(integrity(byRole), [])
  const byDept = regroup(f, 'department')
  assert.deepEqual(byDept.lanes!.map((l) => l.name), ['Finance', 'Legal'])
  assert.deepEqual(byDept.lanes![0].roles, ['clerk', 'mgr'])
  assert.equal(byDept.nodes.find((n) => n.id === 'received')!.lane, byDept.nodes.find((n) => n.id === 'check')!.lane, 'start follows its next step')
  const nothing = { ...f, nodes: f.nodes.map((n) => ({ ...n, raci: undefined })) }
  assert.equal(regroup(nothing, 'role'), nothing)
})

test('flowOrder follows the process, not the file', () => {
  const f = base()
  const reversed = { ...f, nodes: [...f.nodes].reverse() }
  assert.deepEqual(flowOrder(reversed).map((n) => n.id), ['received', 'check', 'terms', 'approved', 'post', 'done'])
})

test('a looping process still lays out', () => {
  const f = base() // approved -> check closes a loop
  const L = layout({ ...f, nodes: f.nodes.map((n) => ({ ...n, position: undefined })) })
  assert.ok(L.at.get('post')!.x > L.at.get('approved')!.x)
})
