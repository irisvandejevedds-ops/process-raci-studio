import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MemoryAdapter } from '../../src/storage/memory'
import { GitHubAdapter, fromBase64, parseRepo, toBase64 } from '../../src/storage/github'
import { LocalDirectoryAdapter, type DirHandle } from '../../src/storage/local'
import { ConflictError, StorageError, normalizePath, type StorageAdapter } from '../../src/storage/types'

/** A small stand-in for the parts of the GitHub REST API the adapter uses. */
export function fakeGitHub(opts: { token?: string; branches?: string[]; forceBlob?: boolean; truncated?: boolean; files?: Record<string, string>; /** what a branch has, where it differs from the files above */ byBranch?: Record<string, Record<string, string>> } = {}) {
  const token = opts.token ?? 'good'
  const branches = opts.branches ?? ['main', 'dev/x']
  const files = new Map<string, { content: string; sha: string }>()
  let n = 1
  for (const [p, c] of Object.entries(opts.files ?? {})) files.set(p, { content: c, sha: `sha${n++}` })
  const log: { method: string; url: string; body?: any }[] = []
  const commits: string[] = []
  const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(status === 204 ? null : JSON.stringify(body), { status, headers })
  const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input))
    const method = init.method ?? 'GET'
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    log.push({ method, url: url.pathname + url.search, body })
    const auth = (init.headers as Record<string, string>)?.Authorization
    if (auth !== `Bearer ${token}`) return json(401, { message: 'Bad credentials' })
    const m = url.pathname.match(/^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/)
    if (!m || m[1] !== 'acme' || m[2] !== 'procs') return json(404, { message: 'Not Found' })
    const rest = m[3] ?? ''
    if (rest === '') return json(200, { default_branch: 'main', permissions: { push: true } })
    let b = rest.match(/^\/branches\/(.+)$/)
    if (b) return branches.includes(decodeURIComponent(b[1])) ? json(200, {}) : json(404, { message: 'Branch not found' })
    b = rest.match(/^\/git\/trees\/(.+)$/)
    if (b) {
      if (!branches.includes(decodeURIComponent(b[1]))) return json(404, { message: 'Not Found' })
      return json(200, { tree: [...files.entries()].map(([path, f]) => ({ path, type: 'blob', sha: f.sha, size: f.content.length })).concat([{ path: 'docs', type: 'tree', sha: 't', size: 0 }]), truncated: !!opts.truncated })
    }
    b = rest.match(/^\/git\/blobs\/(.+)$/)
    if (b) {
      const f = [...files.values()].find((x) => x.sha === b![1])
      return f ? json(200, { content: toBase64(f.content), encoding: 'base64' }) : json(404, { message: 'Not Found' })
    }
    b = rest.match(/^\/contents\/(.+)$/)
    if (b) {
      const path = decodeURIComponent(b[1])
      const ref = url.searchParams.get('ref')
      const there = ref ? opts.byBranch?.[ref]?.[path] : undefined
      const cur = method === 'GET' && there !== undefined ? { content: there, sha: `ref-${ref}-${path}` } : files.get(path)
      if (method === 'GET') {
        if (!cur) return json(404, { message: 'Not Found' })
        return json(200, opts.forceBlob ? { type: 'file', content: '', encoding: 'none', sha: cur.sha, size: cur.content.length } : { type: 'file', content: toBase64(cur.content).replace(/(.{60})/g, '$1\n'), encoding: 'base64', sha: cur.sha, size: cur.content.length })
      }
      if (method === 'PUT') {
        if (cur && !body.sha) return json(422, { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' })
        if (cur && body.sha !== cur.sha) return json(409, { message: `${path} does not match ${body.sha}` })
        if (!cur && body.sha) return json(404, { message: 'Not Found' })
        const sha = `sha${n++}`
        files.set(path, { content: fromBase64(body.content), sha })
        commits.push(body.message)
        return json(cur ? 200 : 201, { content: { sha }, commit: { message: body.message } })
      }
      if (method === 'DELETE') {
        if (!cur) return json(404, { message: 'Not Found' })
        if (body.sha !== cur.sha) return json(409, { message: 'does not match' })
        files.delete(path)
        commits.push(body.message)
        return json(200, { commit: {} })
      }
    }
    return json(404, { message: 'Not Found' })
  }) as typeof fetch
  return { fetch: fetchImpl, files, log, commits }
}

/** What every store must do the same way. */
async function contract(make: () => Promise<StorageAdapter>) {
  const a = await make()
  assert.deepEqual(await a.list(), [])
  const w1 = await a.write('one.raci.json', '{"a":1}\n')
  assert.ok(w1.revision)
  const r1 = await a.read('one.raci.json')
  assert.equal(r1.content, '{"a":1}\n')
  assert.equal(r1.revision, w1.revision)
  await assert.rejects(a.write('one.raci.json', 'x'), (e) => e instanceof ConflictError && e.reason === 'exists')
  const w2 = await a.write('one.raci.json', '{"a":2}\n', { revision: r1.revision })
  assert.notEqual(w2.revision, r1.revision)
  await assert.rejects(a.write('one.raci.json', 'stale', { revision: r1.revision }), (e) => e instanceof ConflictError && e.reason === 'changed')
  assert.equal((await a.read('one.raci.json')).content, '{"a":2}\n')
  await a.write('one.raci.json', '{"a":3}\n', { overwrite: true })
  assert.equal((await a.read('one.raci.json')).content, '{"a":3}\n')
  // folders, spaces and non-ASCII text
  const text = '{"name":"Rückerstattung – 返金 ✓"}\n'
  await a.write('Team A/Refund process.raci.json', text)
  assert.equal((await a.read('Team A/Refund process.raci.json')).content, text)
  await a.write('notes.md', '# hi')
  assert.deepEqual((await a.list()).map((f) => f.path), ['Team A/Refund process.raci.json', 'notes.md', 'one.raci.json'])
  await assert.rejects(a.read('missing.raci.json'), (e) => e instanceof StorageError && e.code === 'notfound')
  // rename and remove
  await a.rename('one.raci.json', 'two.raci.json')
  assert.ok(!(await a.list()).some((f) => f.path === 'one.raci.json'))
  assert.equal((await a.read('two.raci.json')).content, '{"a":3}\n')
  const t = await a.read('two.raci.json')
  await assert.rejects(a.remove('two.raci.json', { revision: 'old' }), ConflictError)
  await a.remove('two.raci.json', { revision: t.revision })
  await a.remove('two.raci.json')
  assert.ok(!(await a.list()).some((f) => f.path === 'two.raci.json'))
}

test('memory adapter follows the store contract', () => contract(async () => new MemoryAdapter()))

test('github adapter follows the store contract', async () => {
  const gh = fakeGitHub()
  await contract(async () => GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'procs', fetch: gh.fetch }))
  assert.ok(gh.commits.length > 3)
})

test('github adapter works in a sub-folder of a branch', async () => {
  const gh = fakeGitHub({ files: { 'README.md': '# readme', 'docs/a.raci.json': '{}', 'other/b.raci.json': '{}' } })
  const a = await GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'procs', branch: 'dev/x', path: '/docs/', fetch: gh.fetch })
  assert.equal(a.branch, 'dev/x')
  assert.equal(a.detail, 'dev/x · docs')
  assert.deepEqual((await a.list()).map((f) => f.path), ['a.raci.json'])
  await a.write('new.raci.json', '{}', { message: 'Add the new process' })
  assert.ok(gh.files.has('docs/new.raci.json'))
  assert.equal(gh.commits.at(-1), 'Add the new process')
  const put = gh.log.find((l) => l.method === 'PUT')!
  assert.equal(put.body.branch, 'dev/x')
  assert.ok(put.url.includes('/contents/docs/new.raci.json'))
})

test('github adapter reads large files through the blob endpoint', async () => {
  const gh = fakeGitHub({ forceBlob: true, files: { 'big.raci.json': '{"big":true}' } })
  const a = await GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'procs', fetch: gh.fetch })
  assert.equal((await a.read('big.raci.json')).content, '{"big":true}')
  assert.ok(gh.log.some((l) => l.url.includes('/git/blobs/')))
})

test('github errors are explained', async () => {
  const gh = fakeGitHub()
  await assert.rejects(GitHubAdapter.connect({ token: 'wrong', owner: 'acme', repo: 'procs', fetch: gh.fetch }), (e) => e instanceof StorageError && e.code === 'auth')
  await assert.rejects(GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'nope', fetch: gh.fetch }), (e) => e instanceof StorageError && e.code === 'notfound')
  await assert.rejects(GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'procs', branch: 'ghost', fetch: gh.fetch }), /branch "ghost"/)
  const down = (async () => { throw new TypeError('Failed to fetch') }) as typeof fetch
  await assert.rejects(GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'procs', fetch: down }), (e) => e instanceof StorageError && e.code === 'network')
  const limited = (async () => new Response(JSON.stringify({ message: 'API rate limit exceeded' }), { status: 403, headers: { 'x-ratelimit-remaining': '0' } })) as typeof fetch
  await assert.rejects(GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'procs', fetch: limited }), (e) => e instanceof StorageError && e.code === 'rate')
  const a = await GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'procs', fetch: gh.fetch })
  gh.files.set('x.raci.json', { content: '{}', sha: 'zzz' })
  await assert.rejects(a.write('x.raci.json', '{}', { revision: 'old' }), (e) => e instanceof ConflictError && e.reason === 'changed')
})

test('a truncated tree is reported', async () => {
  const gh = fakeGitHub({ truncated: true })
  const a = await GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'procs', fetch: gh.fetch })
  await a.list()
  assert.equal(a.truncated, true)
})

test('parseRepo accepts the usual spellings', () => {
  assert.deepEqual(parseRepo('acme/procs'), { owner: 'acme', repo: 'procs' })
  assert.deepEqual(parseRepo('https://github.com/acme/procs.git'), { owner: 'acme', repo: 'procs' })
  assert.deepEqual(parseRepo('git@github.com:acme/procs.git'), { owner: 'acme', repo: 'procs' })
  assert.deepEqual(parseRepo('github.com/acme/procs/tree/main/docs/maps'), { owner: 'acme', repo: 'procs', branch: 'main', path: 'docs/maps' })
  assert.equal(parseRepo('just-a-word'), null)
  assert.equal(parseRepo(''), null)
})

test('base64 handles text of any size and script', () => {
  const t = 'ünï ✓ 返金\n'.repeat(20000)
  assert.equal(fromBase64(toBase64(t)), t)
})

test('paths are normalised and cannot climb out', () => {
  assert.equal(normalizePath('/a//b/./c.raci.json'), 'a/b/c.raci.json')
  assert.throws(() => normalizePath('../x'), StorageError)
})

test('github adapter knows which branch is the default one', async () => {
  const gh = fakeGitHub({ files: { 'a.raci-history.json': 'on dev' }, byBranch: { main: { 'a.raci-history.json': 'on main' } } })
  const main = await GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'procs', fetch: gh.fetch })
  assert.equal(main.defaultBranch, 'main')
  assert.equal(main.onDefaultBranch, true)
  assert.equal(main.compareUrl(), undefined)
  const dev = await GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'procs', branch: 'dev/x', path: 'ops', fetch: gh.fetch })
  assert.equal(dev.defaultBranch, 'main')
  assert.equal(dev.onDefaultBranch, false)
  assert.equal(dev.compareUrl(), 'https://github.com/acme/procs/compare/main...dev/x?expand=1')
  assert.equal(dev.commitsUrl('a.raci.json'), 'https://github.com/acme/procs/commits/dev/x/ops/a.raci.json')
})

test('a file can be read as it is on another branch', async () => {
  const gh = fakeGitHub({ files: { 'a.raci-history.json': 'on dev' }, byBranch: { main: { 'a.raci-history.json': 'on main' } } })
  const dev = await GitHubAdapter.connect({ token: 'good', owner: 'acme', repo: 'procs', branch: 'dev/x', fetch: gh.fetch })
  assert.equal((await dev.read('a.raci-history.json')).content, 'on dev')
  assert.equal((await dev.readAt('a.raci-history.json', 'main')).content, 'on main')
  await assert.rejects(dev.readAt('nothing.json', 'main'), (e) => e instanceof StorageError && e.code === 'notfound')
  assert.ok(gh.log.some((l) => l.url.includes('ref=main')))
})

/** A folder tree held in memory: strings are files, objects are folders. */
function fakeFolder(tree: Record<string, unknown>): DirHandle {
  const missing = () => new DOMException('not there', 'NotFoundError')
  return {
    kind: 'directory',
    name: 'repo',
    async getDirectoryHandle(name: string) {
      const t = tree[name]
      if (!t || typeof t !== 'object') throw missing()
      return fakeFolder(t as Record<string, unknown>)
    },
    async getFileHandle(name: string) {
      const t = tree[name]
      if (typeof t !== 'string') throw missing()
      return { kind: 'file', name, async getFile() { return { text: async () => t, lastModified: 1, size: t.length } as unknown as File }, async createWritable() { throw new Error('read only') } }
    },
    async removeEntry() { throw new Error('read only') },
    async *entries() { /* unused */ },
  } as unknown as DirHandle
}

test('a folder that is a git clone says which branch it is on and which is main', async () => {
  const git = (over: Record<string, unknown>) => new LocalDirectoryAdapter(fakeFolder({ '.git': over }))
  assert.deepEqual(await git({ HEAD: 'ref: refs/heads/feature/x\n', refs: { remotes: { origin: { HEAD: 'ref: refs/remotes/origin/main\n' } } } }).gitBranch(), { branch: 'feature/x', main: 'main' })
  assert.deepEqual(await git({ HEAD: 'ref: refs/heads/master\n', refs: { heads: { master: 'abc\n' } } }).gitBranch(), { branch: 'master', main: 'master' })
  assert.deepEqual(await git({ HEAD: 'ref: refs/heads/dev\n', 'packed-refs': '# pack-refs\nabc123 refs/heads/main\ndef456 refs/heads/dev\n' }).gitBranch(), { branch: 'dev', main: 'main' })
  assert.deepEqual(await git({ HEAD: '4f2a9c0d1e\n' }).gitBranch(), { branch: undefined, main: undefined }, 'a detached head has no branch')
})

test('a folder that is not a git clone says nothing about branches', async () => {
  assert.equal(await new LocalDirectoryAdapter(fakeFolder({ 'a.raci.json': '{}' })).gitBranch(), undefined)
  assert.equal(await new LocalDirectoryAdapter(fakeFolder({ '.git': 'gitdir: ../elsewhere' })).gitBranch(), undefined, 'a worktree has a .git file, not a folder')
})
