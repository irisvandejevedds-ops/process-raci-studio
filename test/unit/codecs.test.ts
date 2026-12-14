import { test } from 'node:test'
import assert from 'node:assert/strict'
import sample from '../../src/sample.raci.json'
import { serialize, tidy, updateStep, type ProcessFile } from '../../src/model'
import { csvText, fromRaciCsv, lettersText, parseCsv, parseLetters, toRaciCsv } from '../../src/codecs/csv'
import { toBoardCsv } from '../../src/codecs/board'
import { fromMermaid, mermaidIds, parseMermaid, toMermaid } from '../../src/codecs/mermaid'
import { fromMarkdown, markdownTables, toMarkdown } from '../../src/codecs/markdown'
import { toSvg, wrap } from '../../src/codecs/svg'
import { detectFormat, exportText, importText, mergeCsv } from '../../src/codecs'

const base = () => structuredClone(sample) as ProcessFile
const same = (a: ProcessFile, b: ProcessFile) => assert.deepEqual(JSON.parse(serialize(a)), JSON.parse(serialize(b)))

test('csv parsing handles quotes, newlines, delimiters and a BOM', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","line1\nline2"\r\n\r\n'), [['a', 'b'], ['x, y', 'line1\nline2']])
  assert.deepEqual(parseCsv('\uFEFFa;b\n1;2'), [['a', 'b'], ['1', '2']])
  assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']])
  assert.deepEqual(parseCsv('say,"he said ""hi"""'), [['say', 'he said "hi"']])
  const rows = [['a', 'b,c', 'd"e', ' pad '], ['', 'x\ny', '', '']]
  assert.deepEqual(parseCsv(csvText(rows)), rows)
})

test('RACI letters in a cell', () => {
  assert.deepEqual(parseLetters(''), [])
  assert.deepEqual(parseLetters('R'), ['R'])
  assert.deepEqual(parseLetters('a/r'), ['A', 'R'])
  assert.deepEqual(parseLetters('R, C'), ['R', 'C'])
  assert.deepEqual(parseLetters('AR'), ['A', 'R'])
  assert.deepEqual(parseLetters('Responsible'), ['R'])
  assert.equal(parseLetters('maybe'), null)
  assert.equal(parseLetters('Fri 5pm'), null)
  assert.equal(lettersText(['R', 'A']), 'A/R')
})

test('RACI table round trip keeps roles, lanes, letters and details', () => {
  const f = base()
  const back = fromRaciCsv(toRaciCsv(f, { roleIds: true }).text, 'Invoice approval').file
  assert.deepEqual(back.roles.map((r) => r.id), ['clerk', 'mgr', 'counsel'])
  const get = (file: ProcessFile, id: string) => file.nodes.find((n) => n.id === id)!
  for (const id of ['check', 'terms', 'post']) {
    assert.deepEqual(get(back, id).raci, get(f, id).raci, id)
    const laneName = (file: ProcessFile, lane?: string) => file.lanes!.find((l) => l.id === lane)!.name
    assert.equal(laneName(back, get(back, id).lane), laneName(f, get(f, id).lane), 'lanes come back by name')
  }
  assert.equal(get(back, 'post').sla, '2 business days')
  assert.equal(back.nodes.length, 3, 'only steps with RACI are in the table')
  assert.ok(back.edges.length === 2)
})

test('a spreadsheet table of any shape can be imported', () => {
  const tsv = ['Process step\tOwner notes\tAlice\tBob\tCarol', 'Receive order\tsee wiki\tR\tA\tI', 'Pack it\tfragile\tA/R\t\tC', 'Ship it\t\tI\tR\tAccountable'].join('\n')
  const { file, warnings } = fromRaciCsv(tsv, 'Order flow')
  assert.deepEqual(file.roles.map((r) => r.name), ['Alice', 'Bob', 'Carol'])
  assert.deepEqual(file.nodes.map((n) => n.label), ['Receive order', 'Pack it', 'Ship it'])
  assert.deepEqual(file.nodes[1].raci, { A: ['alice'], R: ['alice'], C: ['carol'] })
  assert.deepEqual(file.nodes[2].raci, { I: ['alice'], R: ['bob'], A: ['carol'] })
  assert.deepEqual(file.nodes[0].metadata, { 'Owner notes': 'see wiki' })
  assert.equal(file.edges.length, 2)
  assert.ok(warnings.some((w) => /row order/.test(w)))
  assert.equal(file.id, 'order-flow')
  assert.throws(() => fromRaciCsv('', 'x'), /No steps/)
  assert.throws(() => fromRaciCsv('Step\n', 'x'), /No steps/)
})

test('unreadable RACI cells are reported but do not stop the import', () => {
  const r = fromRaciCsv('Step,Ann,Ben\nOne,R,A\nTwo,perhaps,R\nThree,A,R', 'x')
  assert.ok(r.warnings.some((w) => /Row 3, Ann/.test(w)))
  assert.equal(r.file.nodes.length, 3)
})

test('lane, type and id columns are understood', () => {
  const csv = 'Step ID,Step,Type,Lane,Ann\ns1,Begin,start,Front,\ns2,Decide,decision,Front,\ns3,Do,task,Back,R/A\ns4,Finish,end,Back,'
  const { file } = fromRaciCsv(csv, 'x')
  assert.deepEqual(file.nodes.map((n) => [n.id, n.type, n.lane]), [['s1', 'start', 'front'], ['s2', 'decision', 'front'], ['s3', 'task', 'back'], ['s4', 'end', 'back']])
  assert.deepEqual(file.lanes!.map((l) => l.name), ['Front', 'Back'])
})

test('importing a table into an open process updates its RACI', () => {
  const f = base()
  const csv = toRaciCsv(f).text.replace('Check invoice,Finance,R,A,', 'Check invoice,Finance,A,R,').replace('2 business days', '3 business days')
  const edited = csv.split('\r\n').map((l) => (l.startsWith('check,') ? 'check,Check invoice,Finance,A,R,,,,' : l)).join('\r\n')
  const out = mergeCsv(f, edited)
  assert.deepEqual(out.file.nodes.find((n) => n.id === 'check')!.raci, { R: ['mgr'], A: ['clerk'] })
  assert.ok(out.updated >= 1)
  const withNew = mergeCsv(f, 'Step,Auditor\nCheck invoice,C\nNo such step,R')
  assert.ok(withNew.file.roles.some((r) => r.name === 'Auditor'))
  assert.ok(withNew.warnings.some((w) => /no step called "No such step"/.test(w)))
  assert.deepEqual(withNew.file.nodes.find((n) => n.id === 'check')!.raci!.C, ['auditor'])
})

test('task board export', () => {
  const f = base()
  const rows = parseCsv(toBoardCsv(f).text)
  assert.deepEqual(rows[0], ['Name', 'Group', 'Owner (Responsible)', 'Accountable', 'Consulted', 'Informed', 'Status', 'Depends on', 'SLA', 'Description', 'Notes'])
  assert.equal(rows.length, 4, 'three tasks and a header')
  const post = rows.find((r) => r[0] === 'Post payment')!
  assert.deepEqual([post[1], post[2], post[3], post[5], post[6], post[8]], ['ERP system', 'AP Clerk', 'AP Clerk', 'Manager', 'Not started', '2 business days'])
  const milestones = parseCsv(toBoardCsv(f, { milestones: true, group: 'process', stepId: true }).text)
  assert.equal(milestones.length, 7)
  assert.equal(milestones[1][1], 'Invoice approval')
  assert.ok(milestones[0].includes('Type') && milestones[0].includes('Step ID'))
  const terms = parseCsv(toBoardCsv(f).text).find((r) => r[0] === 'Review terms')!
  assert.equal(terms[7], 'Check invoice', 'depends on the step before it')
})

test('mermaid ids are safe and stable', () => {
  const m = mermaidIds(['end', 'a-b', 'a_b', '1x', 'ok'])
  assert.deepEqual([...m.values()], ['end_', 'a_b', 'a_b_2', 'n1x', 'ok'])
})

test('mermaid export reads back to the same map', () => {
  const f = base()
  const text = toMermaid(f).text
  assert.ok(text.startsWith('flowchart LR'))
  assert.ok(text.includes('subgraph lane_fin["Finance"]'))
  assert.ok(text.includes('approved -->|"Yes"| post'))
  const { file } = fromMermaid(text, 'Invoice approval')
  assert.deepEqual(file.nodes.map((n) => [n.id, n.type, n.label, n.lane]).sort(), f.nodes.map((n) => [n.id, n.type, n.label, n.lane]).sort())
  assert.deepEqual(file.edges.map((e) => [e.source, e.target, e.label]).sort(), f.edges.map((e) => [e.source, e.target, e.label]).sort())
  assert.deepEqual(file.lanes!.map((l) => l.name).sort(), ['Counsel', 'ERP system', 'Finance'])
})

test('mermaid syntax people actually write', () => {
  const g = parseMermaid(`%% a comment
graph TD
  A[Start here] --> B{Is it ok?}
  B -- yes --> C(Do it)
  B -->|no| D((Stop))
  C --> E & F
  E:::big --> G[("Database")] ; F --> G
  classDef big fill:#f9f
  style A fill:#fff
  subgraph one [First lane]
    C
    E
  end
  subgraph "Second lane"
    F
  end
  H --- I
  I -.-> J
  J ==> K
  K -- "quoted" --> L
  L --text--> M
  M<-->N
`)
  const ids = g.nodes.map((n) => n.id)
  assert.deepEqual(ids, ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N'])
  assert.equal(g.nodes.find((n) => n.id === 'A')!.label, 'Start here')
  assert.equal(g.nodes.find((n) => n.id === 'B')!.shape, 'diamond')
  assert.equal(g.nodes.find((n) => n.id === 'G')!.label, 'Database')
  const edge = (a: string, b: string) => g.edges.find((e) => e.source === a && e.target === b)
  assert.equal(edge('B', 'C')!.label, 'yes')
  assert.equal(edge('B', 'D')!.label, 'no')
  assert.ok(edge('C', 'E') && edge('C', 'F'), 'a group on the right')
  assert.ok(edge('E', 'G') && edge('F', 'G') && edge('H', 'I') && edge('I', 'J') && edge('J', 'K'))
  assert.equal(edge('K', 'L')!.label, 'quoted')
  assert.equal(edge('L', 'M')!.label, 'text')
  assert.ok(edge('M', 'N') && edge('N', 'M'), 'both ways')
  assert.deepEqual(g.lanes.map((l) => l.name), ['First lane', 'Second lane'])
  assert.equal(g.nodes.find((n) => n.id === 'C')!.lane, 'one')
  assert.equal(g.nodes.find((n) => n.id === 'F')!.lane, 'second-lane')
  assert.deepEqual(g.skipped, [])
  const { file } = fromMermaid('flowchart LR\nA([Begin]) --> B[Work] --> C(((Finish)))')
  assert.deepEqual(file.nodes.map((n) => n.type), ['start', 'task', 'end'])
})

test('mermaid errors say what is wrong', () => {
  assert.throws(() => fromMermaid('sequenceDiagram\nA->>B: hi'), /different kind of Mermaid/)
  assert.throws(() => fromMermaid('hello world'), /does not look like a Mermaid flowchart/)
  assert.throws(() => fromMermaid('flowchart LR\n'), /no steps/)
  const r = fromMermaid('flowchart LR\nA --> B\n??? nonsense here')
  assert.ok(r.warnings.some((w) => /Skipped 1 line/.test(w)))
})

test('labels with quotes and line breaks survive Mermaid', () => {
  const f = updateStep(base(), 'check', (s) => ({ ...s, label: 'Check "big" invoice\nTwice' }))
  const { file } = fromMermaid(toMermaid(f).text)
  assert.equal(file.nodes.find((n) => n.id === 'check')!.label, 'Check "big" invoice\nTwice')
})

test('markdown round trip is lossless', () => {
  const f = base()
  const md = toMarkdown(f).text
  assert.ok(md.startsWith('---\nschemaVersion: 1\nid: invoice-approval'))
  assert.ok(md.includes('```mermaid'))
  assert.ok(md.includes('| Step | ID | AP Clerk | Manager | Counsel |'))
  const out = fromMarkdown(md)
  same(out.file, f)
  assert.deepEqual(out.warnings, [])
})

test('markdown round trip with awkward text and ids', () => {
  let f = base()
  f = updateStep(f, 'check', (s) => ({ ...s, label: 'Check | verify', description: 'Line one\nLine two | pipe', notes: 'a -> b --> c', metadata: { weird: 'x --> y' } }))
  f = { ...f, nodes: f.nodes.map((n) => (n.id === 'terms' ? { ...n, id: 'review-terms' } : n)), edges: f.edges.map((e) => ({ ...e, source: e.source === 'terms' ? 'review-terms' : e.source, target: e.target === 'terms' ? 'review-terms' : e.target })) }
  f = { ...f, description: 'About "this" process', metadata: { owner: 'finance' } }
  const out = fromMarkdown(toMarkdown(f).text)
  same(out.file, f)
})

test('markdown without extras still gives a usable process', () => {
  const f = base()
  const md = toMarkdown(f, { extras: false }).text
  assert.ok(!md.includes('raci-studio:extras'))
  const { file } = fromMarkdown(md)
  assert.equal(file.nodes.length, 6)
  assert.ok(file.nodes.every((n) => n.position), 'layout is rebuilt')
  assert.deepEqual(file.nodes.find((n) => n.id === 'check')!.raci, f.nodes.find((n) => n.id === 'check')!.raci)
})

test('hand-written markdown is understood', () => {
  const md = `# Onboarding

Some words.

\`\`\`mermaid
flowchart LR
  a([Hired]) --> b[Order laptop] --> c[Create accounts] --> d(((Day one)))
\`\`\`

| Step | Ann | Bob |
|---|---|---|
| Order laptop | A/R | I |
| Create accounts | R | A |
`
  const { file, warnings } = fromMarkdown(md)
  assert.equal(file.name, 'Onboarding')
  assert.deepEqual(file.roles.map((r) => r.name), ['Ann', 'Bob'])
  assert.deepEqual(file.nodes.map((n) => n.type), ['start', 'task', 'task', 'end'])
  assert.deepEqual(file.nodes.find((n) => n.id === 'b')!.raci, { A: ['ann'], R: ['ann'], I: ['bob'] })
  assert.deepEqual(file.nodes.find((n) => n.id === 'c')!.raci, { R: ['ann'], A: ['bob'] })
  assert.deepEqual(warnings, [])
  assert.throws(() => fromMarkdown('Just a note.'), /Nothing to import/)
})

test('markdown tables are found outside code fences only', () => {
  const t = markdownTables('| a | b |\n|---|---|\n| 1 | x \\| y |\n\n```\n| no | table |\n|---|---|\n```\n')
  assert.equal(t.length, 1)
  assert.deepEqual(t[0], [['a', 'b'], ['1', 'x | y']])
})

test('svg picture', () => {
  const f = updateStep(base(), 'check', (s) => ({ ...s, label: 'A <script>alert(1)</script> & "co"' }))
  const { text, width, height } = toSvg(f, { title: true })
  assert.ok(text.startsWith('<svg'))
  assert.ok(!text.includes('<script>'))
  assert.ok(text.includes('&lt;script&gt;') || text.includes('…'))
  assert.ok(width > 600 && height > 300)
  assert.equal((text.match(/marker-end/g) ?? []).length, 6, 'one arrow per link')
  assert.ok(text.includes('Invoice approval'))
  assert.ok(toSvg(f, { theme: 'dark' }).text.includes('#11171d'))
  assert.deepEqual(wrap('one two three four five six seven', 10, 2), ['one two', 'three fo…'])
  assert.deepEqual(wrap(''), [''])
})

test('formats are detected and imported', () => {
  const f = base()
  const json = serialize(f)
  assert.equal(detectFormat('x.raci.json', json), 'json')
  assert.equal(detectFormat('pasted', json), 'json')
  assert.equal(detectFormat('x.md', ''), 'markdown')
  assert.equal(detectFormat('pasted', toMarkdown(f).text), 'markdown')
  assert.equal(detectFormat('pasted', 'flowchart LR\nA-->B'), 'mermaid')
  assert.equal(detectFormat('pasted', '%% hi\ngraph TD\nA-->B'), 'mermaid')
  assert.equal(detectFormat('pasted', 'Step,Ann\nOne,R'), 'csv')
  assert.equal(detectFormat('pasted', 'plain words'), null)
  for (const format of ['json', 'markdown', 'mermaid', 'csv'] as const) {
    const text = exportText(f, format === 'csv' ? 'csv' : format).text
    const r = importText(text, { name: `invoice.${format === 'json' ? 'raci.json' : format === 'markdown' ? 'md' : format === 'mermaid' ? 'mmd' : 'csv'}` })
    assert.equal(r.format, format)
    assert.ok(r.file.nodes.length >= 3, format)
  }
  assert.equal(importText('Step,Ann\nOne,R', { name: 'my-table.csv' }).file.name, 'My table')
  assert.throws(() => importText('plain words'), /Could not tell/)
  assert.throws(() => importText('{"nope":1}', { name: 'x.json' }), /schemaVersion/)
})

test('every export format produces something', () => {
  const f = tidy(base())
  for (const id of ['json', 'markdown', 'mermaid', 'csv', 'board', 'svg'] as const) assert.ok(exportText(f, id).text.length > 50, id)
})
