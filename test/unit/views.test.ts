import { test } from 'node:test'
import assert from 'node:assert/strict'
import sample from '../../src/sample.raci.json'
import { addAttachment, addHandoff, setAccess, setSubprocess, updateStep, type ProcessFile } from '../../src/model'
import { buildCatalog } from '../../src/catalog'
import { addGroup, addPerson, addWorkspaceRole, assignProcess, blankWorkspace } from '../../src/workspace'
import {
  allRecordRows, connectionsTable, groupOfProcess, involvement, processRows, processesTable, reachTable, totalsTable, parseViewer, processRoleIds, reachOf, recordRows, recordsTable, relations, roleIdsForKeys, roleKey, roleOptions,
  searchRows, takesPart, totalsByRole, viewerKeys, viewerName, viewerValue,
} from '../../src/views'

const base = () => structuredClone(sample) as ProcessFile

/** The sample plus a document, and a workspace where Ana fills AP Clerk and Manager, and Bo is a Manager. */
function world() {
  let f = base()
  f = { ...f, nodes: [...f.nodes, { id: 'policy', type: 'document', label: 'Travel policy', raci: { R: ['clerk'], A: ['mgr'] }, access: { editors: ['clerk'], readers: ['counsel', 'mgr'] } }], edges: [...f.edges, { id: 'e9', source: 'check', target: 'policy' }] }
  f = { ...f, nodes: f.nodes.map((n) => (n.id === 'check' ? addAttachment(n, { url: 'https://example.com/checklist', title: 'Checklist' }) : n.id === 'policy' ? addAttachment(addAttachment(n, { url: 'https://acme.sharepoint.com/policy.docx', title: 'Policy file' }), { url: '\\\\fs\\hr\\policy.pdf', title: 'Print copy' }) : n)) }
  let ws = blankWorkspace('Acme')
  const clerk = addWorkspaceRole(ws, 'AP Clerk'); ws = clerk.ws
  const mgr = addWorkspaceRole(ws, 'Manager'); ws = mgr.ws
  const ana = addPerson(ws, { name: 'Ana Costa', roles: [clerk.id, mgr.id] }); ws = ana.ws
  const bo = addPerson(ws, { name: 'Bo Lin', roles: [mgr.id] }); ws = bo.ws
  return { f, ws, clerk: clerk.id, mgr: mgr.id, ana: ana.id, bo: bo.id }
}

test('a viewer is a role or a person, and survives being written as text', () => {
  assert.deepEqual(parseViewer('role:clerk'), { kind: 'role', id: 'clerk' })
  assert.deepEqual(parseViewer('person:ana'), { kind: 'person', id: 'ana' })
  assert.deepEqual(parseViewer('role:~ap clerk'), { kind: 'role', id: '~ap clerk' })
  assert.equal(parseViewer(''), undefined)
  assert.equal(parseViewer('team:x'), undefined)
  assert.equal(viewerValue({ kind: 'person', id: 'ana' }), 'person:ana')
  assert.equal(viewerValue(undefined), '')
})

test('in one process a person stands for the roles they fill that the process uses', () => {
  const { f, ws, ana, bo } = world()
  assert.deepEqual(processRoleIds(f, ws, { kind: 'role', id: 'clerk' }), ['clerk'])
  assert.deepEqual(processRoleIds(f, ws, { kind: 'role', id: 'nobody' }), [])
  assert.deepEqual(processRoleIds(f, ws, { kind: 'person', id: ana }), ['clerk', 'mgr'])
  assert.deepEqual(processRoleIds(f, ws, { kind: 'person', id: bo }), ['mgr'])
  assert.deepEqual(processRoleIds(f, ws, { kind: 'person', id: 'ghost' }), [])
  assert.equal(viewerName(f, ws, { kind: 'person', id: ana }), 'Ana Costa')
  assert.equal(viewerName(f, ws, { kind: 'role', id: 'counsel' }), 'Counsel')
  assert.equal(viewerName(undefined, ws, { kind: 'role', id: '~night shift' }), 'night shift')
})

test('what a role takes part in: letters in R A C I order, and what it may do with a document', () => {
  const { f } = world()
  const clerk = involvement(f, ['clerk'])
  assert.deepEqual(clerk.map((i) => [i.step.id, i.letters.join(''), i.access ?? '']), [['check', 'R', ''], ['terms', 'C', ''], ['policy', 'R', 'editors'], ['post', 'RA', '']], 'in the order the process flows')
  const counsel = involvement(f, ['counsel'])
  assert.deepEqual(counsel.map((i) => [i.step.id, i.letters.join(''), i.access ?? '']), [['terms', 'R', ''], ['policy', '', 'readers']], 'reading a document counts even with no letter')
  assert.deepEqual(involvement(f, []), [])
  // several roles together (a person): letters are joined and the stronger access wins
  const both = takesPart(f.nodes.find((n) => n.id === 'policy')!, ['clerk', 'mgr'])!
  assert.deepEqual([both.letters.join(''), both.access], ['RA', 'editors'])
  assert.equal(takesPart(f.nodes.find((n) => n.id === 'received')!, ['clerk', 'mgr']), undefined)
})

test('across processes a role is the shared role, or else the same name', () => {
  const { f, ws, clerk } = world()
  assert.equal(roleKey(ws, { id: 'clerk', name: 'AP Clerk' }), clerk)
  assert.equal(roleKey(ws, { id: 'x1', name: 'ap clerk' }), clerk, 'a process may call it something else with the same name')
  assert.equal(roleKey(ws, { id: 'counsel', name: 'Counsel' }), '~counsel')
  const other: ProcessFile = { schemaVersion: 1, id: 'payments', name: 'Payments', roles: [{ id: 'cashier', name: 'AP Clerk' }, { id: 'c', name: 'Counsel' }], nodes: [{ id: 'pay', type: 'task', label: 'Pay', raci: { R: ['cashier'], A: ['c'] } }], edges: [] }
  const options = roleOptions(ws, [f, other])
  assert.deepEqual(options.map((o) => [o.name, o.shared, o.processes]), [['AP Clerk', true, 2], ['Manager', true, 1], ['Counsel', false, 2]])
  const cat = buildCatalog([{ path: 'a.raci.json', file: f }, { path: 'b.raci.json', file: other }])
  const clerkReach = reachOf(cat, ws, { kind: 'role', id: clerk })
  assert.deepEqual(clerkReach.map((r) => [r.process.id, r.steps.map((s) => s.step.id)]), [['invoice-approval', ['check', 'terms', 'policy', 'post']], ['payments', ['pay']]])
  const counselReach = reachOf(cat, ws, { kind: 'role', id: '~counsel' })
  assert.deepEqual(counselReach.map((r) => r.process.id), ['invoice-approval', 'payments'])
  assert.deepEqual(roleIdsForKeys(other, ws, viewerKeys(ws, { kind: 'role', id: clerk })), ['cashier'])
  const totals = totalsByRole(cat, ws)
  assert.deepEqual(totals.get(clerk), { R: 4, A: 1, C: 1, I: 0, processes: 2 })
  assert.equal(totals.get('~counsel')!.A, 1)
})

test('a person is looked at through every shared role they fill', () => {
  const { f, ws, ana, bo } = world()
  const cat = buildCatalog([{ path: 'a.raci.json', file: f }])
  const forAna = reachOf(cat, ws, { kind: 'person', id: ana })
  assert.deepEqual(forAna[0].steps.map((s) => s.step.id), ['check', 'terms', 'policy', 'post'])
  const forBo = reachOf(cat, ws, { kind: 'person', id: bo })
  assert.ok(forBo[0].steps.some((s) => s.step.id === 'check' && s.letters.join('') === 'A'))
  assert.deepEqual(reachOf(cat, ws, { kind: 'person', id: 'ghost' }), [])
})

test('records: each document is a row, with who is responsible, who may edit and who may only read', () => {
  const { f, ws, ana, bo } = world()
  const rows = recordRows(f, ws, { path: 'invoice.raci.json' })
  assert.equal(rows.length, 1)
  const r = rows[0]
  assert.equal(r.title, 'Travel policy')
  assert.equal(r.kind, 'document')
  assert.deepEqual(r.responsible.map((x) => x.name), ['AP Clerk'])
  assert.deepEqual(r.accountable.map((x) => x.name), ['Manager'])
  assert.deepEqual(r.editors.map((x) => x.name), ['AP Clerk'])
  assert.deepEqual(r.readers.map((x) => x.name), ['Counsel', 'Manager'])
  assert.deepEqual(r.locations.map((l) => [l.title, l.platform]), [['Policy file', 'sharepoint'], ['Print copy', 'networkshare']])
  assert.deepEqual(r.people.responsible.map((p) => p.id), [ana])
  assert.deepEqual(r.people.readers.map((p) => p.id).sort(), [ana, bo].sort(), 'people come from the workspace roles')
  assert.equal(r.process.path, 'invoice.raci.json')
})

test('records can include the links kept on other steps, and a role that edits is not also listed as read-only', () => {
  const { f, ws } = world()
  const g = { ...f, nodes: f.nodes.map((n) => (n.id === 'policy' ? setAccess(setAccess(n, 'clerk', 'editors'), 'mgr', 'readers') : n)) }
  assert.equal(recordRows(g, ws, { links: true }).length, 2)
  const link = recordRows(g, ws, { links: true }).find((x) => x.kind === 'link')!
  assert.equal(link.title, 'Checklist')
  assert.equal(link.step.id, 'check')
  assert.deepEqual(link.responsible.map((x) => x.name), ['AP Clerk'])
  assert.deepEqual([link.editors, link.readers], [[], []])
  // a role listed under both lists by hand is shown once, as an editor
  const sloppy = { ...f, nodes: f.nodes.map((n) => (n.id === 'policy' ? { ...n, access: { editors: ['clerk'], readers: ['clerk', 'mgr'] } } : n)) }
  assert.deepEqual(recordRows(sloppy, ws)[0].readers.map((x) => x.id), ['mgr'])
})

test('a viewer sees the records they have something to do with, and how', () => {
  const { f, ws } = world()
  const [row] = recordRows(f, ws)
  const mine = (id: string) => (r: { id: string }) => r.id === id
  assert.deepEqual(relations(row, mine('clerk')), ['responsible', 'editor'])
  assert.deepEqual(relations(row, mine('mgr')), ['accountable', 'reader'])
  assert.deepEqual(relations(row, mine('counsel')), ['reader'])
  assert.deepEqual(relations(row, mine('stranger')), [])
})

test('searching finds records by title, place, role or person', () => {
  const { f, ws } = world()
  const cat = buildCatalog([{ path: 'a.raci.json', file: f }])
  const rows = allRecordRows(cat, ws, { links: true })
  assert.equal(rows.length, 2)
  assert.equal(searchRows(rows, '').length, 2)
  assert.deepEqual(searchRows(rows, 'travel').map((r) => r.title), ['Travel policy'])
  assert.deepEqual(searchRows(rows, 'sharepoint').map((r) => r.title), ['Travel policy'])
  assert.deepEqual(searchRows(rows, 'checklist').map((r) => r.kind), ['link'])
  assert.deepEqual(searchRows(rows, 'ana costa').map((r) => r.title).sort(), ['Checklist', 'Travel policy'])
  assert.deepEqual(searchRows(rows, 'zzz'), [])
})

test('the register is a table with a header, ready to be a CSV', () => {
  const { f, ws } = world()
  const t = recordsTable(recordRows(f, ws))
  assert.deepEqual(t[0], ['Process', 'Record', 'Kind', 'Step', 'Responsible', 'Accountable', 'Responsible people', 'Where kept', 'Address', 'Can edit', 'Editor people', 'Read only', 'Reader people'])
  assert.equal(t.length, 2)
  assert.deepEqual(t[1].slice(0, 5), ['Invoice approval', 'Travel policy', 'Document', 'Travel policy', 'AP Clerk'])
  assert.equal(t[1][7], 'SharePoint; Network share')
  assert.equal(t[1][11], 'Counsel; Manager')
  assert.equal(recordsTable(recordRows(f, ws), { process: false })[0][0], 'Record')
  // an empty process makes a table with only a header
  assert.equal(recordsTable([]).length, 1)
  void updateStep
})

test('the tables for all processes: who does what, role totals, the processes, and how they connect', () => {
  const { f, ws: w0, clerk, mgr } = world()
  const payments: ProcessFile = { schemaVersion: 1, id: 'payments', name: 'Payments', roles: [{ id: 'cashier', name: 'AP Clerk' }], nodes: [{ id: 'begin', type: 'start', label: 'Payment requested' }, { id: 'pay', type: 'task', label: 'Pay', raci: { R: ['cashier'], A: ['cashier'] } }], edges: [{ id: 'e1', source: 'begin', target: 'pay' }] }
  const linked = { ...f, nodes: f.nodes.map((n) => (n.id === 'done' ? addHandoff(n, { process: 'payments', step: 'begin' }, 'paid') : n.id === 'post' ? { ...setSubprocess(n, { process: 'payments' }), type: 'process' } : n)) }
  const g = addGroup(w0, 'Finance')
  const ws = assignProcess(g.ws, 'invoice-approval', g.id)
  const cat = buildCatalog([{ path: 'a.raci.json', file: linked }, { path: 'b.raci.json', file: payments }])

  const reach = reachTable(reachOf(cat, ws, { kind: 'role', id: clerk }))
  assert.deepEqual(reach[0], ['Process', 'Step', 'Type', 'Lane', 'Responsible', 'Accountable', 'Consulted', 'Informed', 'Document access'])
  assert.deepEqual(reach[1], ['Invoice approval', 'Check invoice', 'task', 'Finance', 'R', '', '', '', ''])
  assert.ok(reach.some((r) => r[0] === 'Payments' && r[1] === 'Pay' && r[4] === 'R' && r[5] === 'A'), 'the other process counts, through the shared role')
  assert.ok(reach.some((r) => r[1] === 'Travel policy' && r[8] === 'Can edit'))

  const totals = totalsTable(cat, ws)
  assert.deepEqual(totals[0], ['Role', 'Shared role', 'Responsible', 'Accountable', 'Consulted', 'Informed', 'Processes', 'People'])
  assert.deepEqual(totals[1], ['AP Clerk', 'Yes', '4', '2', '1', '0', '2', 'Ana Costa'])
  assert.equal(totals[2][0], 'Manager')
  assert.equal(totals.find((r) => r[0] === 'Counsel')![1], 'No', 'a role no shared role matches is marked')
  void mgr

  const rows = processRows(cat, ws)
  assert.deepEqual(rows.map((r) => [r.name, r.group, r.handoffsOut, r.handoffsIn]), [['Payments', '', 0, 2], ['Invoice approval', 'Finance', 2, 0]], 'ungrouped first, then by group')
  assert.equal(groupOfProcess(ws, 'invoice-approval'), 'Finance')
  assert.equal(groupOfProcess(ws, 'payments'), '')
  assert.deepEqual(processesTable(rows)[0].slice(0, 3), ['Process', 'Group', 'File'])

  const conn = connectionsTable(cat)
  assert.equal(conn.length, 3)
  assert.deepEqual(conn.slice(1).map((r) => [r[0], r[1], r[2], r[3], r[4], r[5], r[6]]).sort(), [
    ['Invoice approval', 'Done', 'Hand-off', 'Payments', 'Payment requested', 'paid', 'Yes'],
    ['Invoice approval', 'Post payment', 'Sub-process', 'Payments', '', '', 'Yes'],
  ])
  // a link to a process that is not there is marked
  const lonely = buildCatalog([{ path: 'a.raci.json', file: linked }])
  assert.deepEqual(connectionsTable(lonely).slice(1).map((r) => r[6]), ['No', 'No'])
}) 
