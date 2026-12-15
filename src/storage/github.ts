// A GitHub repository, through the REST API with a personal access token.
// Every save is a commit on the chosen branch. Files are matched by git blob sha, so an edit made
// on GitHub in the meantime is detected instead of overwritten.
import { byPath, ConflictError, StorageError, isRelevantPath, basename, normalizePath, type FileEntry, type ReadResult, type StorageAdapter, type WriteOptions } from './types'

export interface GitHubConfig {
  token: string
  owner: string
  repo: string
  /** Leave empty for the repository's default branch */
  branch?: string
  /** Only look at this folder of the repository */
  path?: string
  apiBase?: string
  fetch?: typeof fetch
}

export const toBase64 = (text: string): string => {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
export const fromBase64 = (b64: string): string => {
  const bin = atob(b64.replace(/\s/g, ''))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

/** Accepts "owner/repo", a github.com address, an ssh address, or a link to a folder on a branch. */
export function parseRepo(input: string): { owner: string; repo: string; branch?: string; path?: string } | null {
  let s = input.trim().replace(/\.git$/, '').replace(/\/+$/, '')
  s = s.replace(/^git@github\.com:/, '').replace(/^(https?:\/\/)?(www\.)?github\.com\//, '')
  const parts = s.split('/').filter(Boolean)
  if (parts.length < 2 || !/^[\w.-]+$/.test(parts[0]) || !/^[\w.-]+$/.test(parts[1])) return null
  const out: { owner: string; repo: string; branch?: string; path?: string } = { owner: parts[0], repo: parts[1] }
  if (parts[2] === 'tree' && parts[3]) {
    out.branch = decodeURIComponent(parts[3])
    if (parts.length > 4) out.path = parts.slice(4).map(decodeURIComponent).join('/')
  }
  return out
}

const encodePath = (p: string) => p.split('/').map(encodeURIComponent).join('/')

export class GitHubAdapter implements StorageAdapter {
  readonly kind = 'github' as const
  readonly autosave = false
  readonly persistent = true
  readonly label: string
  readonly detail: string
  /** true when GitHub says the file list was cut short (very large repositories) */
  truncated = false
  /** false when the token can read but not write */
  canPush = true
  private readonly f: typeof fetch
  private readonly base: string
  private readonly prefix: string

  private constructor(private cfg: GitHubConfig, readonly branch: string, readonly defaultBranch: string = branch) {
    this.f = cfg.fetch ?? ((...a) => fetch(...a))
    this.base = cfg.apiBase ?? 'https://api.github.com'
    this.prefix = normalizePath(cfg.path ?? '')
    this.label = `${cfg.owner}/${cfg.repo}`
    this.detail = `${branch}${this.prefix ? ` · ${this.prefix}` : ''}`
  }

  /** Checks the token and repository, picks the branch, and returns a ready adapter. */
  static async connect(cfg: GitHubConfig): Promise<GitHubAdapter> {
    const probe = new GitHubAdapter(cfg, cfg.branch ?? '', '')
    const repo = (await probe.api('GET', `/repos/${cfg.owner}/${cfg.repo}`)) as { default_branch: string; permissions?: { push?: boolean } }
    const branch = cfg.branch?.trim() || repo.default_branch
    if (cfg.branch?.trim()) await probe.api('GET', `/repos/${cfg.owner}/${cfg.repo}/branches/${encodePath(branch)}`).catch((e) => {
      if (e instanceof StorageError && e.code === 'notfound') throw new StorageError('notfound', `The branch "${branch}" was not found in ${cfg.owner}/${cfg.repo}.`)
      throw e
    })
    const adapter = new GitHubAdapter(cfg, branch, repo.default_branch)
    adapter.canPush = repo.permissions?.push !== false
    return adapter
  }

  private async api(method: string, path: string, body?: unknown): Promise<unknown> {
    let res: Response
    try {
      res = await this.f(this.base + path, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${this.cfg.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
    } catch {
      throw new StorageError('network', 'Could not reach GitHub. Check the connection.')
    }
    if (res.status === 204) return null
    const text = await res.text()
    let data: { message?: string } | null = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      /* not JSON */
    }
    if (res.ok) return data
    const msg = data?.message ?? res.statusText
    if (res.status === 401) throw new StorageError('auth', 'GitHub did not accept the token. It may be wrong or expired.')
    if (res.status === 403 || res.status === 429) {
      if (res.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(msg)) throw new StorageError('rate', 'GitHub is limiting requests. Wait a few minutes and try again.')
      throw new StorageError('permission', 'The token cannot do that. It needs Contents access (read and write) to this repository.')
    }
    if (res.status === 404) throw new StorageError('notfound', 'Not found. Check the repository, the branch and that the token can see this repository.')
    if (res.status === 409) throw new ConflictError(path, 'changed')
    if (res.status === 422 && /sha/i.test(msg)) throw new ConflictError(path, /wasn't supplied|already exists/i.test(msg) ? 'exists' : 'changed')
    throw new StorageError('other', `GitHub said: ${msg}`)
  }

  private full(path: string) {
    const p = normalizePath(path)
    return this.prefix ? `${this.prefix}/${p}` : p
  }
  private repoPath = (tail: string) => `/repos/${this.cfg.owner}/${this.cfg.repo}${tail}`

  async list(): Promise<FileEntry[]> {
    const tree = (await this.api('GET', this.repoPath(`/git/trees/${encodeURIComponent(this.branch)}?recursive=1`))) as { tree: { path: string; type: string; sha: string; size?: number }[]; truncated?: boolean }
    this.truncated = !!tree.truncated
    const cut = this.prefix ? `${this.prefix}/` : ''
    return tree.tree
      .filter((t) => t.type === 'blob' && t.path.startsWith(cut) && isRelevantPath(t.path))
      .map((t) => ({ path: t.path.slice(cut.length), name: basename(t.path), size: t.size, revision: t.sha }))
      .sort(byPath)
  }

  /** True on the repository's default branch, where a process counts as published. Any other branch is work in progress. */
  get onDefaultBranch(): boolean {
    return this.branch === this.defaultBranch
  }

  /** The page on GitHub for comparing this branch with the default one, where it can be merged. Absent on the default branch. */
  compareUrl(): string | undefined {
    if (this.onDefaultBranch || this.base !== 'https://api.github.com') return undefined
    const enc = (b: string) => b.split('/').map(encodeURIComponent).join('/')
    return `https://github.com/${this.cfg.owner}/${this.cfg.repo}/compare/${enc(this.defaultBranch)}...${enc(this.branch)}?expand=1`
  }

  /** The page on GitHub that lists the commits that touched a file on this branch. */
  commitsUrl(path: string): string | undefined {
    if (this.base !== 'https://api.github.com') return undefined
    const enc = (b: string) => b.split('/').map(encodeURIComponent).join('/')
    return `https://github.com/${this.cfg.owner}/${this.cfg.repo}/commits/${enc(this.branch)}/${enc(this.full(path))}`
  }

  async read(path: string): Promise<ReadResult> {
    return this.readAt(path, this.branch)
  }

  /** Reads a file as it is on another branch (or at a commit), such as the default branch. */
  async readAt(path: string, ref: string): Promise<ReadResult> {
    const file = (await this.api('GET', this.repoPath(`/contents/${encodePath(this.full(path))}?ref=${encodeURIComponent(ref)}`))) as { type?: string; content?: string; encoding?: string; sha: string; size?: number }
    if (Array.isArray(file) || (file.type && file.type !== 'file')) throw new StorageError('other', `${path} is not a file`)
    let b64 = file.content
    if (file.encoding !== 'base64' || (!b64 && (file.size ?? 0) > 0)) {
      // files over 1 MB come without content; the blob endpoint has them
      const blob = (await this.api('GET', this.repoPath(`/git/blobs/${file.sha}`))) as { content: string }
      b64 = blob.content
    }
    return { content: fromBase64(b64 ?? ''), revision: file.sha }
  }

  private async currentSha(path: string): Promise<string | undefined> {
    try {
      return (await this.read(path)).revision
    } catch (e) {
      if (e instanceof StorageError && e.code === 'notfound') return undefined
      throw e
    }
  }

  async write(path: string, content: string, opts: WriteOptions = {}) {
    const full = this.full(path)
    let sha = opts.revision
    if (sha === undefined && opts.overwrite) sha = await this.currentSha(path)
    const body = {
      message: opts.message || `${sha ? 'Update' : 'Add'} ${full}`,
      content: toBase64(content),
      branch: this.branch,
      ...(sha ? { sha } : {}),
    }
    try {
      const res = (await this.api('PUT', this.repoPath(`/contents/${encodePath(full)}`), body)) as { content?: { sha?: string } }
      return { revision: res.content?.sha }
    } catch (e) {
      if (e instanceof ConflictError) throw new ConflictError(normalizePath(path), sha ? 'changed' : 'exists')
      if (e instanceof StorageError && e.code === 'notfound' && sha) throw new ConflictError(normalizePath(path), 'changed')
      throw e
    }
  }

  async remove(path: string, opts: { revision?: string; message?: string } = {}) {
    const full = this.full(path)
    const sha = opts.revision ?? (await this.currentSha(path))
    if (!sha) return
    try {
      await this.api('DELETE', this.repoPath(`/contents/${encodePath(full)}`), { message: opts.message || `Delete ${full}`, sha, branch: this.branch })
    } catch (e) {
      if (e instanceof ConflictError) throw new ConflictError(normalizePath(path), 'changed')
      throw e
    }
  }

  async rename(from: string, to: string, opts: { revision?: string; message?: string } = {}) {
    const { content } = await this.read(from)
    const out = await this.write(to, content, { message: opts.message || `Rename ${this.full(from)} to ${this.full(to)}` })
    await this.remove(from, { revision: opts.revision, message: opts.message || `Rename ${this.full(from)} to ${this.full(to)} (remove old file)` })
    return out
  }
}

// ---- remembering connections (never the token, unless asked) ----

const KEY = 'raci.github'
export interface SavedConnection { owner: string; repo: string; branch?: string; path?: string; token?: string }

function store(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function savedConnections(): SavedConnection[] {
  try {
    const list = JSON.parse(store()?.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((c) => c && typeof c.owner === 'string' && typeof c.repo === 'string') : []
  } catch {
    return []
  }
}

export function saveConnection(c: SavedConnection, rememberToken: boolean): void {
  const kept = savedConnections().filter((x) => !(x.owner === c.owner && x.repo === c.repo && (x.path ?? '') === (c.path ?? '')))
  const next: SavedConnection = { owner: c.owner, repo: c.repo, branch: c.branch, path: c.path, ...(rememberToken && c.token ? { token: c.token } : {}) }
  try {
    store()?.setItem(KEY, JSON.stringify([next, ...kept].slice(0, 6)))
  } catch {
    /* storage may be blocked */
  }
}

export function forgetConnection(c: SavedConnection): void {
  try {
    store()?.setItem(KEY, JSON.stringify(savedConnections().filter((x) => !(x.owner === c.owner && x.repo === c.repo && (x.path ?? '') === (c.path ?? '')))))
  } catch {
    /* ignore */
  }
}
