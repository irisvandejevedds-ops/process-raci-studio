import { test } from 'node:test'
import assert from 'node:assert/strict'
import sample from '../../src/sample.raci.json'
import { addStep, deleteRole, integrity, parseProcess, serialize, type ProcessFile } from '../../src/model'
import { validate } from '../../src/validate'

const base = () => structuredClone(sample) as ProcessFile

test('a document block keeps its record, survives saving, and is not flagged as unlinked', () => {
  const made = addStep(base(), { type: 'document', label: 'Returns policy' })
  const role = made.file.roles[0].id
  const f: ProcessFile = {
    ...made.file,
    nodes: made.file.nodes.map((n) => (n.id === made.id ? { ...n, description: 'The 30-day policy', record: { responsible: [role], readers: [role], link: 'https://example.com/policy' } } : n)),
  }
  const again = parseProcess(serialize(f))
  assert.equal(again.nodes.find((n) => n.id === made.id)?.record?.link, 'https://example.com/policy')
  assert.deepEqual(integrity(again), [])
  assert.ok(!validate(again, {}).some((i) => i.step === made.id))
})

test('deleting a role takes it off documents, and a missing role is caught', () => {
  const made = addStep(base(), { type: 'document' })
  const role = made.file.roles[0].id
  const f: ProcessFile = { ...made.file, nodes: made.file.nodes.map((n) => (n.id === made.id ? { ...n, record: { editors: [role] } } : n)) }
  assert.deepEqual(deleteRole(f, role).nodes.find((n) => n.id === made.id)?.record?.editors, [])
  const bad = { ...f, roles: f.roles.filter((r) => r.id !== role) }
  assert.ok(integrity(bad).some((m) => /editors uses missing role/.test(m)))
})

test('a step can open another process, and only by a valid id', () => {
  const f = base()
  f.nodes[0].opens = 'returns-management'
  assert.equal(parseProcess(serialize(f)).nodes[0].opens, 'returns-management')
  f.nodes[0].opens = 'not valid!'
  assert.throws(() => parseProcess(JSON.stringify(f)), /opens must be/)
})

test('the register lists every document block across processes and exports CSV', async () => {
  const { recordsOf, recordsCsv, safeLink } = await import('../../src/records')
  const a = addStep(base(), { type: 'document', label: 'Policy, v2' })
  const withRec: ProcessFile = { ...a.file, nodes: a.file.nodes.map((n) => (n.id === a.id ? { ...n, record: { responsible: [a.file.roles[0].id], link: 'https://example.com/x' } } : n)) }
  const b = addStep(base(), { type: 'document', label: 'Template' })
  const rows = recordsOf([{ path: 'a.raci.json', file: withRec }, { path: 'b.raci.json', file: { ...b.file, id: 'other' } }])
  assert.equal(rows.length, 2)
  assert.equal(rows[0].responsible[0], withRec.roles[0].name)
  const csv = recordsCsv(rows)
  assert.match(csv, /"Policy, v2"/)
  assert.equal(safeLink('javascript:alert(1)'), undefined)
  assert.equal(safeLink('https://example.com/x'), 'https://example.com/x')
})

test('the outline puts a process under the one that opens it', async () => {
  const { outline } = await import('../../src/records')
  const a = { ...base(), id: 'overview' }
  const b = { ...base(), id: 'returns' }
  const c = { ...base(), id: 'alone' }
  a.nodes[0].opens = 'returns'
  assert.deepEqual(outline([b, c, a]).map((x) => [x.index, x.depth]), [[1, 0], [2, 0], [0, 1]])
  // a loop does not run forever
  b.nodes[0].opens = 'overview'
  assert.equal(outline([a, b]).length, 2)
})
