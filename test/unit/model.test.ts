import { test } from 'node:test'
import assert from 'node:assert/strict'
import sample from '../../src/sample.raci.json'
import {
  addLane, addLink, addRole, addStep, changeLane, changeLanes, deleteLane, deleteLink, deleteRole, deleteStep, deleteSteps, duplicateStep, flowOrder,
  integrity, lettersFor, moveLane, moveStep, moveSteps, nextLetters, setLetterOn, parseProcess, regroup, reverseLink, serialize, setLaneColor,
  setLetters, slug, tally, tidy, toggleLetter, uniqueId, updateLane, updateLink, updateRole, layout, NODE_H, NODE_W,
  checkProcess, copySteps, parseClip, pasteSteps, type ProcessFile,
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

test('several steps move, change lane and are deleted as one edit', () => {
  const f = base()
  const L = layout(f)
  const a = L.at.get('check')!
  const b = L.at.get('terms')!
  // both dropped into the bottom lane, in one go: each is read against the layout from before the drag
  const y = L.bands[2].y + 30
  const moved = moveSteps(f, [{ id: 'check', at: { x: a.x, y } }, { id: 'terms', at: { x: b.x, y } }])
  assert.equal(moved.nodes.find((n) => n.id === 'check')!.lane, 'erp')
  assert.equal(moved.nodes.find((n) => n.id === 'terms')!.lane, 'erp')
  assert.equal(moved.nodes.find((n) => n.id === 'received')!.lane, f.nodes.find((n) => n.id === 'received')!.lane, 'steps that were not dragged stay put')
  assert.deepEqual(moveSteps(f, [{ id: 'check', at: a }]).nodes.find((n) => n.id === 'check')!.lane, f.nodes.find((n) => n.id === 'check')!.lane)
  const lanes = changeLanes(f, ['check', 'terms'], 'legal')
  assert.deepEqual(lanes.nodes.filter((n) => ['check', 'terms'].includes(n.id)).map((n) => n.lane), ['legal', 'legal'])
  const pos = lanes.nodes.filter((n) => n.lane === 'legal').map((n) => layout(lanes).at.get(n.id)!)
  assert.ok(pos.every((p, i) => pos.every((q, j) => i === j || Math.abs(p.x - q.x) >= NODE_W || Math.abs(p.y - q.y) >= NODE_H)), 'steps moved into one lane do not sit on each other')
  const gone = deleteSteps(f, ['check', 'terms'])
  assert.equal(gone.nodes.length, f.nodes.length - 2)
  assert.ok(!gone.edges.some((e) => ['check', 'terms'].includes(e.source) || ['check', 'terms'].includes(e.target)))
  assert.deepEqual(integrity(gone), [])
})

test('a letter can be put on, or taken off, several steps at once', () => {
  const f = base()
  const on = setLetterOn(f, ['check', 'terms', 'received'], 'counsel', 'C', true)
  assert.ok(lettersFor(on.nodes.find((n) => n.id === 'check')!, 'counsel').includes('C'))
  assert.ok(lettersFor(on.nodes.find((n) => n.id === 'terms')!, 'counsel').includes('C'))
  assert.equal(on.nodes.find((n) => n.id === 'received')!.raci, undefined, 'start steps get no RACI')
  assert.deepEqual(setLetterOn(on, ['check', 'terms'], 'counsel', 'C', true).nodes, on.nodes)
  const off = setLetterOn(on, ['check', 'terms'], 'counsel', 'C', false)
  assert.ok(!lettersFor(off.nodes.find((n) => n.id === 'check')!, 'counsel').includes('C'))
  assert.deepEqual(integrity(off), [])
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

const overlaps = (f: ProcessFile) => {
  const L = layout(f)
  const bad: string[] = []
  for (const a of f.nodes) for (const b of f.nodes) {
    if (a.id >= b.id || (a.lane ?? '') !== (b.lane ?? '')) continue
    const p = L.rel.get(a.id)!, q = L.rel.get(b.id)!
    if (Math.abs(p.x - q.x) < NODE_W && Math.abs(p.y - q.y) < NODE_H) bad.push(`${a.id}/${b.id}`)
  }
  return bad
}

test('steps are copied with the links among them, their roles and their lanes', () => {
  const f = base()
  const clip = copySteps(f, ['check', 'terms', 'approved'])!
  assert.equal(clip.kind, 'process-raci-studio/steps')
  assert.deepEqual(clip.nodes.map((n) => n.id).sort(), ['approved', 'check', 'terms'])
  assert.deepEqual(clip.edges.map((e) => e.id).sort(), ['e2', 'e3', 'e5'], 'only links between the copied steps')
  assert.deepEqual(clip.roles.map((r) => r.id).sort(), ['clerk', 'counsel', 'mgr'])
  assert.deepEqual(clip.lanes.map((l) => l.id).sort(), ['fin', 'legal'])
  assert.deepEqual(clip.lanes.find((l) => l.id === 'fin')!.roles, ['clerk', 'mgr'])
  assert.ok(clip.nodes.every((n) => n.position && Number.isFinite(n.position.x)), 'positions are written out')
  assert.equal(copySteps(f, ['nope']), null)
  assert.equal(copySteps(f, ['nope', 'done'])!.nodes.length, 1)
  assert.deepEqual(f, base(), 'copying changes nothing')
})

test('pasting into the same process makes new steps and links, a little to the side', () => {
  const f = base()
  const clip = copySteps(f, ['check', 'terms', 'approved'])!
  const r = pasteSteps(f, clip)
  assert.equal(r.ids.length, 3)
  assert.ok(r.ids.every((id) => !f.nodes.some((n) => n.id === id)), 'new ids')
  assert.equal(r.file.nodes.length, 9)
  assert.equal(r.file.edges.length, 9)
  assert.doesNotThrow(() => checkProcess(r.file))
  const copyOf = (id: string) => r.file.nodes.find((n) => n.id === r.ids[['check', 'terms', 'approved'].indexOf(id)])!
  const linked = (a: string, b: string) => r.file.edges.some((e) => e.source === copyOf(a).id && e.target === copyOf(b).id)
  assert.ok(linked('check', 'terms') && linked('terms', 'approved') && linked('approved', 'check'), 'the links between them are kept')
  assert.ok(!r.file.edges.some((e) => r.ids.includes(e.source) !== r.ids.includes(e.target)), 'and none leads out to the originals')
  assert.deepEqual(copyOf('check').raci, f.nodes.find((n) => n.id === 'check')!.raci)
  assert.equal(copyOf('check').label, 'Check invoice')
  assert.equal(copyOf('terms').lane, 'legal')
  assert.deepEqual(r.addedRoles, [])
  assert.deepEqual(r.addedLanes, [])
  assert.deepEqual(overlaps(r.file), [])
  const again = pasteSteps(r.file, clip)
  assert.equal(again.file.nodes.length, 12)
  assert.deepEqual(overlaps(again.file), [], 'a second paste does not stack on the first')
  assert.deepEqual(f, base(), 'the process pasted into is not changed in place')
})

test('pasting into another process matches roles and lanes by name and adds what is missing', () => {
  const other: ProcessFile = {
    schemaVersion: 1, id: 'other', name: 'Other',
    roles: [{ id: 'ap-clerk', name: 'ap clerk' }],
    lanes: [{ id: 'money', name: 'FINANCE' }],
    nodes: [{ id: 'check', type: 'task', label: 'Something else', lane: 'money' }],
    edges: [],
  }
  const r = pasteSteps(other, copySteps(base(), ['check', 'terms'])!)
  assert.deepEqual(r.addedRoles.sort(), ['Counsel', 'Manager'])
  assert.deepEqual(r.addedLanes, ['Counsel'])
  assert.doesNotThrow(() => checkProcess(r.file))
  const check = r.file.nodes.find((n) => n.id === r.ids[0])!
  assert.notEqual(check.id, 'check', 'an id that is taken gets another')
  assert.equal(r.file.nodes.find((n) => n.id === 'check')!.label, 'Something else')
  assert.equal(check.lane, 'money', 'Finance is the lane that is already there')
  assert.deepEqual(check.raci!.R, ['ap-clerk'], 'AP Clerk is the role that is already there')
  const terms = r.file.nodes.find((n) => n.id === 'terms')!
  assert.equal(terms.lane, 'legal')
  assert.deepEqual(r.file.lanes!.map((l) => l.name), ['FINANCE', 'Counsel'])
  assert.deepEqual(r.file.lanes![1].roles, ['counsel'], 'a new lane keeps its roles, under the ids they have here')
  assert.equal(r.file.edges.length, 1)
  assert.deepEqual(overlaps(r.file), [])
})

test('a process without lanes takes pasted steps without lanes', () => {
  const plain: ProcessFile = { schemaVersion: 1, id: 'plain', roles: [], nodes: [], edges: [] }
  const r = pasteSteps(plain, copySteps(base(), ['check', 'terms'])!)
  assert.equal(r.file.lanes, undefined)
  assert.deepEqual(r.addedLanes, [])
  assert.ok(r.file.nodes.every((n) => n.lane === undefined))
  assert.deepEqual(r.addedRoles.sort(), ['AP Clerk', 'Counsel', 'Manager'])
  assert.doesNotThrow(() => checkProcess(r.file))
})

test('a clip is read from text, and anything else is refused', () => {
  const clip = copySteps(base(), ['check', 'terms'])!
  assert.deepEqual(parseClip(JSON.stringify(clip)), clip)
  assert.deepEqual(parseClip(`\n  ${JSON.stringify(clip, null, 2)}\n`), clip)
  for (const text of ['', 'hello', '{}', '[]', '{"kind":"process-raci-studio/steps"}', JSON.stringify(base()), '{"nope', JSON.stringify({ ...clip, version: 2 }), JSON.stringify({ ...clip, nodes: [] })]) {
    assert.equal(parseClip(text), null, text.slice(0, 40))
  }
  assert.equal(parseClip(JSON.stringify({ ...clip, nodes: [{ ...clip.nodes[0], type: 'blob' }] })), null, 'a step of an unknown kind')
  assert.equal(parseClip(JSON.stringify({ ...clip, roles: [] })), null, 'a role that is not in the clip')
  assert.equal(parseClip(JSON.stringify({ ...clip, edges: [{ id: 'e9', source: 'check', target: 'ghost' }] })), null, 'a link to a step that is not in the clip')
  assert.equal(parseClip(JSON.stringify({ ...clip, nodes: [clip.nodes[0], clip.nodes[0]] })), null, 'the same step twice')
  assert.equal(parseClip('x'.repeat(2_000_001)), null)
})
