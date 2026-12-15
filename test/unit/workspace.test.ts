import { test } from 'node:test'
import assert from 'node:assert/strict'
import sample from '../../src/sample.raci.json'
import type { ProcessFile } from '../../src/model'
import {
  addPerson, addWorkspaceRole, adoptRoles, blankWorkspace, deletePerson, deleteWorkspaceRole, importRoles, initials,
  moveWorkspaceRole, parseWorkspace, peopleForProcessRole, peopleForRole, rolesOfPerson, serializeWorkspace,
  updatePerson, updateWorkspaceRole, validIcon, workspaceRoleFor,
} from '../../src/workspace'
import { isRelevantPath, isProcessPath, isWorkspaceFile } from '../../src/storage/types'

const proc = () => structuredClone(sample) as ProcessFile

function sampleWorkspace() {
  let { ws, id: clerk } = addWorkspaceRole(blankWorkspace('Acme'), 'AP Clerk', 'Finance')
  const mgr = addWorkspaceRole(ws, 'Finance Manager')
  ws = mgr.ws
  const ana = addPerson(ws, { name: 'Ana Costa', email: 'ana@example.com', icon: '🦊', roles: [clerk, mgr.id] })
  const bo = addPerson(ana.ws, { name: 'Bo Lin', roles: [clerk] })
  return { ws: bo.ws, clerk, mgr: mgr.id, ana: ana.id, bo: bo.id }
}

test('the workspace file is its own kind of file, not a process', () => {
  assert.equal(isWorkspaceFile('workspace.raci-workspace.json'), true)
  assert.equal(isWorkspaceFile('ops/workspace.raci-workspace.json'), true)
  assert.equal(isProcessPath('workspace.raci-workspace.json'), false)
  assert.equal(isRelevantPath('workspace.raci-workspace.json'), true)
  assert.equal(isWorkspaceFile('my.raci.json'), false)
})

test('roles get unique ids and are edited without touching the original', () => {
  const a = blankWorkspace()
  const r1 = addWorkspaceRole(a, 'Reviewer')
  const r2 = addWorkspaceRole(r1.ws, 'Reviewer', ' Legal ')
  assert.deepEqual(r2.ws.roles.map((r) => r.id), ['reviewer', 'reviewer-2'])
  assert.equal(r2.ws.roles[1].department, 'Legal')
  assert.equal(a.roles.length, 0)
  const renamed = updateWorkspaceRole(r2.ws, 'reviewer-2', { name: 'Counsel', department: '' })
  assert.equal(renamed.roles[1].name, 'Counsel')
  assert.equal('department' in renamed.roles[1], false)
  assert.deepEqual(moveWorkspaceRole(renamed, 'reviewer-2', -1).roles.map((r) => r.id), ['reviewer-2', 'reviewer'])
  assert.equal(moveWorkspaceRole(renamed, 'reviewer', -1), renamed)
})

test('people hold roles, and a role knows who fills it', () => {
  const { ws, clerk, mgr, ana, bo } = sampleWorkspace()
  assert.deepEqual(peopleForRole(ws, clerk).map((p) => p.id), [ana, bo])
  assert.deepEqual(peopleForRole(ws, mgr).map((p) => p.id), [ana])
  assert.deepEqual(rolesOfPerson(ws, bo).map((r) => r.id), [clerk])
  assert.equal(ws.people[0].icon, '🦊')
})

test('a person cannot hold a role that does not exist, and blank fields are dropped', () => {
  const { ws, bo } = sampleWorkspace()
  const next = updatePerson(ws, bo, { roles: ['nope', 'ap-clerk', 'ap-clerk'], email: '  ', title: ' Analyst ' })
  const p = next.people.find((x) => x.id === bo)!
  assert.deepEqual(p.roles, ['ap-clerk'])
  assert.equal('email' in p, false)
  assert.equal(p.title, 'Analyst')
})

test('deleting a role takes it off every person; deleting a person keeps the roles', () => {
  const { ws, clerk, ana, bo } = sampleWorkspace()
  const gone = deleteWorkspaceRole(ws, clerk)
  assert.deepEqual(gone.people.find((p) => p.id === ana)!.roles, ['finance-manager'])
  assert.deepEqual(gone.people.find((p) => p.id === bo)!.roles, [])
  const fewer = deletePerson(ws, ana)
  assert.equal(fewer.people.length, 1)
  assert.equal(fewer.roles.length, 2)
})

test('initials and icons', () => {
  assert.equal(initials('Ana Costa'), 'AC')
  assert.equal(initials('  madonna '), 'M')
  assert.equal(initials('Jean Luc Picard'), 'JP')
  assert.equal(initials(''), '?')
  assert.equal(validIcon('🦊'), true)
  assert.equal(validIcon('way too long for an icon'), false)
  assert.equal(validIcon('data:image/png;base64,AAAA'), true)
  assert.equal(validIcon('data:image/png;base64,' + 'A'.repeat(70_000)), false)
})

test('a process role is matched to a workspace role by id, then by name', () => {
  const { ws, clerk, ana, bo } = sampleWorkspace()
  const p = proc()
  const byId = { id: 'ap-clerk', name: 'Something else' }
  const byName = { id: 'clerk', name: 'ap clerk' }
  assert.equal(workspaceRoleFor(ws, byId)?.id, clerk)
  assert.equal(workspaceRoleFor(ws, byName)?.id, clerk)
  assert.equal(workspaceRoleFor(ws, { id: 'x', name: 'Nobody' }), undefined)
  assert.deepEqual(peopleForProcessRole(ws, byName).map((x) => x.id), [ana, bo])
  assert.deepEqual(peopleForProcessRole(ws, { id: 'x', name: 'Nobody' }), [])
  assert.ok(p.roles.length > 0)
})

test('roles move between a process and the workspace without duplicates', () => {
  const p = proc()
  const { ws, added } = adoptRoles(blankWorkspace(), p)
  assert.equal(ws.roles.length, p.roles.length)
  assert.equal(added.length, p.roles.length)
  const again = adoptRoles(ws, p)
  assert.equal(again.ws, ws)
  assert.deepEqual(again.added, [])
  const empty = { ...p, roles: [] }
  const filled = importRoles(empty, ws, ws.roles.map((r) => r.id))
  assert.deepEqual(filled.roles.map((r) => r.id), p.roles.map((r) => r.id))
  assert.equal(importRoles(filled, ws, ws.roles.map((r) => r.id)), filled)
})

test('the file round-trips with a stable key order', () => {
  const { ws } = sampleWorkspace()
  const text = serializeWorkspace(ws)
  assert.deepEqual(parseWorkspace(text), JSON.parse(text))
  assert.equal(serializeWorkspace(parseWorkspace(text)), text)
  assert.deepEqual(Object.keys(JSON.parse(text).people[0]).slice(0, 4), ['id', 'name', 'email', 'icon'])
  assert.ok(text.endsWith('\n'))
})

test('a broken workspace file is refused with a reason', () => {
  const { ws } = sampleWorkspace()
  const bad = (change: (w: Record<string, any>) => void) => {
    const w = structuredClone(ws) as Record<string, any>
    change(w)
    return () => parseWorkspace(JSON.stringify(w))
  }
  assert.throws(() => parseWorkspace('nope'), /Not valid JSON/)
  assert.throws(bad((w) => (w.kind = 'process')), /not a workspace file/)
  assert.throws(bad((w) => (w.schemaVersion = 2)), /Unsupported schemaVersion/)
  assert.throws(bad((w) => (w.people[0].roles = ['ghost'])), /missing role "ghost"/)
  assert.throws(bad((w) => w.people.push({ ...w.people[0] })), /Duplicate person id/)
  assert.throws(bad((w) => (w.people[0].icon = 'x'.repeat(30))), /icon must be/)
  assert.throws(bad((w) => delete w.people), /"people" must be a list/)
})

test('fields this version does not know are kept', () => {
  const { ws } = sampleWorkspace()
  const raw = JSON.parse(serializeWorkspace(ws))
  raw.people[0].nickname = 'Foxy'
  raw.future = { a: 1 }
  const again = JSON.parse(serializeWorkspace(parseWorkspace(JSON.stringify(raw))))
  assert.equal(again.people[0].nickname, 'Foxy')
  assert.deepEqual(again.future, { a: 1 })
})
