import { test } from 'node:test'
import assert from 'node:assert/strict'
import sample from '../../src/sample.raci.json'
import { diffProcess, summarizeDiff } from '../../src/diff'
import { buildLog, changeLines, diffAgainst, exportNotes, lineText } from '../../src/changelog'
import {
  blankHistory, notesOf, parseHistory, previousVersion, publish, serializeHistory, setNote, setVersionNote, statusOf, trimHistory,
  type HistoryFile, type VersionContext,
} from '../../src/versions'
import {
  addAttachment, addHandoff, addLane, addLink, addRole, addStep, deleteStep, setAccess, setLetters, setSubprocess, updateLane, updateLink, updateRole, updateStep, type ProcessFile,
} from '../../src/model'

const base = () => structuredClone(sample) as ProcessFile
const at = (d: number) => `2026-12-${String(10 + d).padStart(2, '0')}T09:00:00.000Z`
/** A history with the sample as v1 and an edited copy as v2 */
function twoVersions() {
  const v1 = base()
  const v2 = updateStep(v1, 'check', (s) => ({ ...s, label: 'Check the invoice', sla: '2 days' }))
  let h = publish(blankHistory(v1.id), v1, { at: at(0), note: 'First' }).history
  h = publish(h, v2, { at: at(1), note: 'Renamed' }).history
  return { v1, v2, h }
}

// ---- the diff sees files, hand-offs, access and sub-processes ----

test('the diff describes files and links, hand-offs, access and the process a step stands for', () => {
  const was = base()
  let now = updateStep(was, 'check', (s) => addAttachment(s, { url: 'https://example.sharepoint.com/sites/ap/policy.docx', title: 'Policy' }))
  now = updateStep(now, 'check', (s) => setAccess(s, 'mgr', 'editors'))
  now = updateStep(now, 'post', (s) => addHandoff(s, { process: 'payments', step: 'start' }, 'to payments'))
  now = updateStep(now, 'terms', (s) => setSubprocess({ ...s, type: 'process' }, { process: 'legal-review' }))
  const d = diffProcess(was, now)
  const by = Object.fromEntries(d.steps.map((s) => [s.id, s]))
  assert.deepEqual(by.check.items.map((i) => [i.list, i.kind]).sort(), [['access', 'added'], ['attachments', 'added']])
  assert.equal(by.check.items.find((i) => i.list === 'access')!.text, 'Manager can edit')
  assert.equal(by.post.items[0].list, 'handoffs')
  assert.equal(by.terms.items.find((i) => i.list === 'subprocess')!.kind, 'added')
  assert.equal(d.counts.changed, 3)
  assert.equal(d.same, false)
})

test('a changed or removed file shows what it was and what it is', () => {
  let was = updateStep(base(), 'check', (s) => addAttachment(s, { url: 'https://example.com/a', title: 'A' }))
  const id = was.nodes.find((n) => n.id === 'check')!.attachments![0].id
  const now = updateStep(was, 'check', (s) => ({ ...s, attachments: s.attachments!.map((a) => ({ ...a, url: 'https://example.com/b' })) }))
  const changed = diffProcess(was, now).steps[0].items[0]
  assert.equal(changed.kind, 'changed')
  assert.equal(changed.id, id)
  assert.match(changed.from!, /example\.com\/a/)
  assert.match(changed.to!, /example\.com\/b/)
  const gone = diffProcess(was, updateStep(was, 'check', (s) => ({ ...s, attachments: [] }))).steps[0].items[0]
  assert.equal(gone.kind, 'removed')
})

// ---- notes in the history ----

test('notes belong to a version or to the draft, and an empty note removes it', () => {
  const { h } = twoVersions()
  let n = setNote(h, 2, 'step:check:label', '  Matches the audit wording  ')
  assert.equal(notesOf(n, 2)['step:check:label'], 'Matches the audit wording')
  assert.deepEqual(notesOf(n, 1), {})
  n = setNote(n, 'draft', 'link:e3', 'Check with legal')
  assert.equal(notesOf(n, 'draft')['link:e3'], 'Check with legal')
  n = setNote(n, 2, 'step:check:label', '')
  assert.deepEqual(notesOf(n, 2), {})
  assert.equal(n.versions[1].notes, undefined, 'no empty notes object is kept')
  n = setNote(n, 'draft', 'link:e3', '')
  assert.equal(n.draftNotes, undefined)
  assert.equal(h.versions[1].notes, undefined, 'the history that was passed in is not changed')
})

test('publishing moves the notes written on the draft into the new version', () => {
  const { v2, h } = twoVersions()
  const withNote = setNote(h, 'draft', 'step:check:sla', 'Agreed with finance')
  const v3 = updateStep(v2, 'check', (s) => ({ ...s, sla: '1 day' }))
  const out = publish(withNote, v3, { at: at(2), note: 'Faster' })
  assert.equal(out.entry!.n, 3)
  assert.deepEqual(out.entry!.notes, { 'step:check:sla': 'Agreed with finance' })
  assert.equal(out.history.draftNotes, undefined)
  assert.equal(publish(out.history, v3, { at: at(3) }).entry, undefined, 'publishing the same process again does nothing')
})

test('notes survive being written to a file and read back', () => {
  let { h } = twoVersions()
  h = setNote(setNote(h, 2, 'step:check:label', 'A'), 'draft', 'role:mgr', 'B')
  const back = parseHistory(serializeHistory(h))
  assert.deepEqual(notesOf(back, 2), { 'step:check:label': 'A' })
  assert.deepEqual(notesOf(back, 'draft'), { 'role:mgr': 'B' })
  assert.equal(serializeHistory(setNote(setNote(h, 2, 'step:check:label', ''), 'draft', 'role:mgr', '')).includes('Notes'), false)
  assert.throws(() => parseHistory(JSON.stringify({ ...JSON.parse(serializeHistory(h)), draftNotes: { a: 3 } })), /draftNotes/)
  const bad = JSON.parse(serializeHistory(h))
  bad.versions[0].notes = ['x']
  assert.throws(() => parseHistory(JSON.stringify(bad)), /notes of version 1/)
})

test('the note written when publishing can be changed afterwards', () => {
  const { h } = twoVersions()
  assert.equal(setVersionNote(h, 2, ' Better words ').versions[1].note, 'Better words')
  assert.equal(setVersionNote(h, 2, '').versions[1].note, undefined)
  assert.equal(setVersionNote(h, 1, 'x').versions[1].note, 'Renamed')
})

// ---- where the process is kept decides whether it counts as published ----

test('on a branch other than the main one the process is work in progress even after publishing', () => {
  const { v2, h } = twoVersions()
  assert.equal(statusOf(h, v2).state, 'published')
  const onBranch: VersionContext = { branchWip: true, branch: 'feature/x' }
  const st = statusOf(h, v2, onBranch)
  assert.equal(st.state, 'draft')
  assert.equal(st.label, 'v2 · WIP', 'it keeps the number it was published under')
  assert.equal(previousVersion(h, v2, onBranch)?.n, 1)
})

test('with the main line known, the process is published once it equals what the main line has', () => {
  const { v1, v2, h } = twoVersions()
  const main = publish(blankHistory(v1.id), v1, { at: at(0) }).history
  const ctx: VersionContext = { branchWip: true, trunk: main }
  const ahead = statusOf(h, v2, ctx)
  assert.equal(ahead.state, 'draft')
  assert.equal(previousVersion(h, v2, ctx)?.n, 1, 'the comparison is with what the main line has')
  const merged = statusOf(h, v2, { branchWip: true, trunk: h })
  assert.equal(merged.state, 'published')
  assert.equal(merged.label, 'v2')
  assert.equal(previousVersion(h, v2, { branchWip: true, trunk: h })?.n, 1)
  const edited = updateStep(v2, 'check', (s) => ({ ...s, sla: '9 days' }))
  const st = statusOf(h, edited, ctx)
  assert.equal(st.label, 'v3 · WIP')
})

test('a process that was never published is version 1 in progress', () => {
  const h = blankHistory('x')
  const st = statusOf(h, base())
  assert.equal(st.label, 'v1 · WIP')
  assert.equal(previousVersion(h, base()), undefined)
  assert.equal(diffAgainst(h, base()).diff.steps.length, base().nodes.length, 'everything counts as added')
})

// ---- change lines ----

test('every kind of change becomes a line with a stable key and a readable text', () => {
  const was = base()
  let now = updateStep(was, 'check', (s) => ({ ...s, label: 'Check the invoice', lane: 'legal' }))
  now = updateStep(now, 'check', (s) => setLetters(s, 'mgr', ['R']))
  const add = addStep(now, { label: 'Pay supplier', after: 'post' })
  now = deleteStep(add.file, 'terms')
  now = updateLink(now, 'e4', { label: 'Approved' })
  now = addLink(now, 'post', 'check', 'Retry').file ?? now
  const role = addRole(now, 'Auditor')
  now = updateRole(role.file, 'clerk', { name: 'AP Specialist' })
  const lane = addLane(now, 'Audit')
  now = updateLane(lane.file, 'fin', { name: 'Finance team' })
  const lines = changeLines(was, now)
  const keys = lines.map((l) => l.key)
  assert.ok(keys.includes('step:check:label'))
  assert.ok(keys.includes('step:check:lane'))
  assert.ok(keys.includes('step:check:raci:R:mgr'))
  assert.ok(keys.includes('step:terms'))
  assert.ok(keys.includes(`step:${add.id}`))
  assert.ok(keys.includes('link:e4:label'))
  assert.ok(keys.includes(`role:${role.id}`))
  assert.ok(keys.includes('role:clerk:name'))
  assert.ok(keys.includes(`lane:${lane.id}`))
  assert.ok(keys.includes('lane:fin:name'))
  assert.equal(new Set(keys).size, keys.length, 'keys are unique within a version')
  const laneLine = lines.find((l) => l.key === 'step:check:lane')!
  assert.equal(laneLine.from, 'Finance', 'a lane is named, not shown as an id')
  assert.equal(laneLine.to, 'Counsel')
  assert.match(lineText(laneLine), /Check the invoice: lane changed \(Finance → Counsel\)/)
  const r = lines.find((l) => l.key === 'step:check:raci:R:mgr')!
  assert.equal(r.what, 'Responsible: Manager added')
  assert.equal(lines.find((l) => l.key === 'step:terms')!.kind, 'removed')
})

test('a link is described by the steps it joins, not by ids', () => {
  const was = base()
  const now = updateLink(was, 'e4', { label: 'Approved' })
  const line = changeLines(was, now).find((l) => l.key === 'link:e4:label')!
  assert.equal(line.subject, 'Approved? → Post payment (Yes)')
  assert.equal(line.target.kind, 'link')
  assert.equal(line.target.id, 'e4')
})

test('moving steps leaves no line, and the first version is one line', () => {
  const was = base()
  const moved = updateStep(was, 'check', (s) => ({ ...s, position: { x: 900, y: 900 } }))
  assert.deepEqual(changeLines(was, moved), [])
  const first = changeLines(undefined, was)
  assert.equal(first.length, 1)
  assert.equal(first[0].key, 'version:created')
  assert.match(first[0].what, /created with 6 steps, 6 links and 3 roles/)
})

test('a step whose extra details changed still gets a line', () => {
  const was = base()
  const now = updateStep(was, 'check', (s) => ({ ...s, metadata: { owner: 'x' } }))
  const lines = changeLines(was, now)
  assert.deepEqual(lines.map((l) => l.key), ['step:check:other'])
})

// ---- the log ----

test('the log lists the work in progress first, then each version, newest first, each compared with the one before', () => {
  const { v2, h } = twoVersions()
  const draft = updateStep(v2, 'post', (s) => ({ ...s, sla: '1 day' }))
  const log = buildLog(h, draft)
  assert.deepEqual(log.map((e) => e.label), ['v3 · WIP', 'v2', 'v1'])
  assert.equal(log[0].scope, 'draft')
  assert.deepEqual(log[0].lines.map((l) => l.key), ['step:post:sla'])
  assert.equal(log[0].base?.n, 2)
  assert.deepEqual(log[1].lines.map((l) => l.key), ['step:check:label', 'step:check:sla'])
  assert.equal(log[1].note, 'Renamed')
  assert.equal(log[2].lines[0].key, 'version:created')
  assert.equal(log[2].base, undefined)
  assert.equal(buildLog(h, v2).length, 2, 'no work-in-progress entry when the process is published')
})

test('notes appear on their lines, and a note whose line is gone is kept as an orphan', () => {
  const { v2, h } = twoVersions()
  const noted = setNote(setNote(h, 2, 'step:check:label', 'Audit wording'), 2, 'step:gone:label', 'Was about something removed')
  const e = buildLog(noted, v2).find((x) => x.scope === 2)!
  assert.equal(e.notes['step:check:label'], 'Audit wording')
  assert.deepEqual(e.orphans, [['step:gone:label', 'Was about something removed']])
})

test('when older versions are not kept the oldest one is not shown as everything added', () => {
  const { v1, v2, h } = twoVersions()
  let long = h
  const v3 = updateStep(v2, 'post', (s) => ({ ...s, sla: '1 day' }))
  long = publish(long, v3, { at: at(2) }).history
  const trimmed = trimHistory(long, 2)
  assert.deepEqual(trimmed.versions.map((v) => v.n), [2, 3])
  const log = buildLog(trimmed, v3)
  assert.deepEqual(log.map((e) => e.label), ['v3', 'v2'])
  const oldest = log[1]
  assert.equal(oldest.earlierNotKept, true)
  assert.deepEqual(oldest.lines, [])
  assert.equal(log[0].lines.length, 1)
  void v1
})

test('versions that exist only on a side branch are marked', () => {
  const { v1, h } = twoVersions()
  const main = publish(blankHistory(v1.id), v1, { at: at(0) }).history
  const log = buildLog(h, h.versions[1].doc, { branchWip: true, trunk: main, branch: 'feature/x' })
  assert.deepEqual(log.map((e) => [e.label, !!e.branchOnly]), [['v2 · WIP', false], ['v2', true], ['v1', false]])
  assert.equal(log[0].base?.n, 1)
})

test('the diff can be taken against any version that is kept', () => {
  const { v2, h } = twoVersions()
  const later = updateStep(v2, 'post', (s) => ({ ...s, sla: '1 day' }))
  const h3 = publish(h, later, { at: at(2) }).history
  assert.equal(diffAgainst(h3, later).base?.n, 2)
  const against1 = diffAgainst(h3, later, {}, 1)
  assert.equal(against1.base?.n, 1)
  assert.equal(against1.diff.steps.length, 2)
  assert.match(summarizeDiff(against1.diff), /2 changed/)
  assert.equal(diffAgainst(h3, later, {}, 99).base, undefined)
})

test('a history file with no notes stays as small as before', () => {
  const { h } = twoVersions()
  const text = serializeHistory(h)
  assert.equal(/notes|draftNotes/i.test(text), false)
  const same: HistoryFile = parseHistory(text)
  assert.equal(same.versions.length, 2)
})

// ---- notes for an export ----

test('every note of the history is listed oldest first with the place it belongs, and the ones with no line left are counted', () => {
  const v1 = base()
  // v2 renames a step and removes another; the draft then puts a label on a link
  const v2 = deleteStep(updateStep(v1, 'check', (s) => ({ ...s, label: 'Check the invoice' })), 'post')
  const draft = updateLink(v2, 'e2', { label: 'Pass on' })
  let h = publish(blankHistory(v1.id), v1, { at: at(0), note: 'First' }).history
  h = publish(h, v2, { at: at(1), note: 'Renamed, and payment moved out' }).history
  h = setNote(h, 2, 'step:check:label', ' Matches the audit wording ')
  h = setNote(h, 2, 'step:post', 'Payment is made in the ERP now')
  h = setNote(h, 2, 'step:nothing:label', 'Written about a line this version never had')
  h = setNote(h, 'draft', 'link:e2:label', 'Ask legal if this wording is fine')

  const { notes, dropped } = exportNotes(h, draft)
  assert.equal(dropped, 1, 'the note on a line that is not in the log is not exported')
  assert.deepEqual(notes.map((n) => [n.version, n.target.kind, n.target.id ?? '', n.text]), [
    ['v1', 'page', '', 'First'],
    ['v2', 'page', '', 'Renamed, and payment moved out'],
    ['v2', 'step', 'check', 'Matches the audit wording'],
    ['v2', 'page', '', 'Payment is made in the ERP now'],
    ['v3 · WIP', 'link', 'e2', 'Ask legal if this wording is fine'],
  ])
  const by = (text: string) => notes.find((n) => n.text.startsWith(text))!
  assert.equal(by('Matches').about, 'name changed (Check invoice → Check the invoice)')
  assert.equal(by('Matches').subject, 'Check the invoice')
  assert.equal(by('Matches').at, at(1))
  assert.equal(by('Payment is made').subject, 'Post payment', 'a step that is gone is named, since the note goes on the page')
  assert.equal(by('Payment is made').about, 'task removed')
  assert.equal(by('First').about, 'published')
  assert.equal(by('Ask legal').at, undefined, 'work in progress has no date')
  assert.equal(by('Ask legal').subject, 'Check the invoice → Review terms')
})

test('a history with no notes gives none, and a note on a lane or a link that is still there stays on it', () => {
  const { v2, h } = twoVersions()
  assert.deepEqual(exportNotes(blankHistory('x'), v2), { notes: [], dropped: 0 })
  const lane = updateLane(v2, 'fin', { name: 'Accounts' })
  const withLane = setNote(h, 'draft', 'lane:fin:name', 'Finance is now called Accounts')
  const out = exportNotes(withLane, lane).notes
  assert.deepEqual(out.filter((n) => n.version !== 'v1' && n.version !== 'v2').map((n) => [n.target.kind, n.target.id]), [['lane', 'fin']])
  assert.equal(exportNotes(withLane, lane).notes.find((n) => n.target.kind === 'lane')!.about, 'name changed (Finance → Accounts)')
})
