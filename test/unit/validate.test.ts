import { test } from 'node:test'
import assert from 'node:assert/strict'
import sample from '../../src/sample.raci.json'
import { RULES, byStep, validate } from '../../src/validate'
import { addStep, deleteLink, setLetters, updateStep, type ProcessFile } from '../../src/model'

const base = () => structuredClone(sample) as ProcessFile
const rules = (f: ProcessFile, cfg = {}) => validate(f, cfg).map((i) => i.rule)

test('the sample has no problems with the default rules', () => {
  assert.deepEqual(validate(base()), [])
})

test('RACI rules', () => {
  let f = base()
  f = updateStep(f, 'check', (s) => ({ ...s, raci: undefined }))
  assert.deepEqual(rules(f).sort(), ['raci.noAccountable', 'raci.noResponsible'])
  f = updateStep(f, 'check', (s) => setLetters(setLetters(s, 'clerk', ['A']), 'mgr', ['A', 'R']))
  assert.deepEqual(rules(f), ['raci.manyAccountable'])
  f = updateStep(f, 'terms', (s) => setLetters(s, 'clerk', ['R']))
  assert.ok(rules(f).includes('raci.laneMismatch'))
  assert.deepEqual(byStep(validate(f)).get('check'), ['More than one Accountable'])
})

test('map rules', () => {
  const f = base()
  assert.ok(rules(deleteLink(f, 'e6')).includes('map.deadEnd'))
  const noStart = { ...f, nodes: f.nodes.filter((n) => n.type !== 'start'), edges: f.edges.filter((e) => e.source !== 'received') }
  assert.ok(rules(noStart).includes('map.noStart'))
  const added = addStep(f).file
  assert.ok(rules(added).includes('map.unconnected'))
  const island = { ...added, edges: [...added.edges, { id: 'z', source: added.nodes[added.nodes.length - 1].id, target: 'done' }] }
  const found = validate(island).filter((i) => i.rule === 'map.unreachable')
  assert.equal(found.length, 1)
  const noLabel = { ...f, edges: f.edges.map((e) => (e.id === 'e4' ? { ...e, label: undefined } : e)) }
  assert.ok(rules(noLabel).includes('map.unlabeledBranch'))
  const oneBranch = { ...f, edges: f.edges.filter((e) => e.id !== 'e5') }
  assert.ok(rules(oneBranch).includes('map.decisionBranches'))
  const noEnd = { ...f, nodes: f.nodes.filter((n) => n.type !== 'end'), edges: f.edges.filter((e) => e.target !== 'done') }
  assert.ok(rules(noEnd).includes('map.noEnd'))
  assert.ok(rules(updateStep(f, 'check', (s) => ({ ...s, label: ' ' }))).includes('map.emptyLabel'))
  assert.ok(rules(updateStep(f, 'check', (s) => ({ ...s, lane: undefined }))).includes('map.noLane'))
})

test('rules can be switched off and on', () => {
  const f = updateStep(base(), 'check', (s) => ({ ...s, raci: undefined }))
  assert.equal(validate(f, { 'raci.noAccountable': false, 'raci.noResponsible': false }).length, 0)
  assert.deepEqual(rules(base(), { 'raci.unusedRole': true }), [], 'every role in the sample is used')
  const extra = { ...base(), roles: [...base().roles, { id: 'idle', name: 'Idle' }] }
  assert.deepEqual(rules(extra), [])
  assert.deepEqual(rules(extra, { 'raci.unusedRole': true }), ['raci.unusedRole'])
  assert.ok(RULES.every((r) => r.label))
})
