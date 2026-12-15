// Hyperlinks and storage paths on steps: where something is kept, and whether it is safe to open from the page.
import type { Attachment } from './types'

export interface Platform { id: string; label: string }

/** What a person can pick, in the order shown. The first group is worked out from the address. */
export const PLATFORMS: Platform[] = [
  { id: 'sharepoint', label: 'SharePoint' },
  { id: 'onedrive', label: 'OneDrive' },
  { id: 'googledrive', label: 'Google Drive' },
  { id: 'dropbox', label: 'Dropbox' },
  { id: 'box', label: 'Box' },
  { id: 'confluence', label: 'Confluence' },
  { id: 'notion', label: 'Notion' },
  { id: 'github', label: 'GitHub' },
  { id: 'teams', label: 'Microsoft Teams' },
  { id: 'slack', label: 'Slack' },
  { id: 'networkshare', label: 'Network share' },
  { id: 'localfile', label: 'This computer' },
  { id: 'web', label: 'Web page' },
  { id: 'other', label: 'Other' },
]
export const platformLabel = (id: string | undefined) => PLATFORMS.find((p) => p.id === id)?.label ?? (id || '')

const HOSTS: [RegExp, string][] = [
  [/(^|\.)sharepoint\.com$/i, 'sharepoint'],
  [/(^|\.)(onedrive\.live\.com|1drv\.ms)$/i, 'onedrive'],
  [/(^|\.)(drive\.google\.com|docs\.google\.com|sheets\.google\.com|slides\.google\.com)$/i, 'googledrive'],
  [/(^|\.)(dropbox\.com|dropboxusercontent\.com)$/i, 'dropbox'],
  [/(^|\.)box\.com$/i, 'box'],
  [/(^|\.)(atlassian\.net|confluence\.com)$/i, 'confluence'],
  [/(^|\.)(notion\.so|notion\.site)$/i, 'notion'],
  [/(^|\.)(github\.com|githubusercontent\.com)$/i, 'github'],
  [/(^|\.)teams\.microsoft\.com$/i, 'teams'],
  [/(^|\.)slack\.com$/i, 'slack'],
]

/** A path on a network share or a disk, as opposed to a web address. */
export const isPath = (url: string) => /^(\\\\|\/\/|[A-Za-z]:[\\/]|\/(?!\/)|~[\\/]|smb:|file:|afp:|nfs:)/i.test(url.trim())

/** The platform an address belongs to, as far as it can be told. */
export function detectPlatform(url: string): string {
  const u = url.trim()
  if (!u) return 'other'
  if (/^(\\\\|\/\/|smb:|afp:|nfs:)/i.test(u)) return 'networkshare'
  if (isPath(u)) return 'localfile'
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`).hostname
    if (/^(mailto|tel):/i.test(u)) return 'other'
    for (const [re, id] of HOSTS) if (re.test(host)) {
      // Confluence lives under /wiki on atlassian.net; Jira and the rest are ordinary web pages
      return id === 'confluence' && /atlassian\.net/i.test(host) && !/\/wiki\b/i.test(u) ? 'web' : id
    }
    return 'web'
  } catch {
    return 'other'
  }
}

export const platformOf = (a: Pick<Attachment, 'url' | 'platform'>) => a.platform || detectPlatform(a.url)

/** An address the browser may be sent to from this page: web pages and mail only. Everything else is shown as text. */
export function safeHref(url: string): string | undefined {
  const u = url.trim()
  if (!u || isPath(u)) return undefined
  const full = /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u) ? `https://${u}` : ''
  if (!full) return undefined
  try {
    const parsed = new URL(full)
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) ? parsed.href : undefined
  } catch {
    return undefined
  }
}

/** A short form for lists: the host and file name of a web address, or the end of a path. */
export function shortAddress(url: string): string {
  const u = url.trim()
  if (isPath(u)) {
    const parts = u.split(/[\\/]+/).filter(Boolean)
    return parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : u
  }
  try {
    const parsed = new URL(/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`)
    const tail = parsed.pathname.split('/').filter(Boolean).pop()
    return tail ? `${parsed.hostname.replace(/^www\./, '')}/…/${decodeURIComponent(tail)}` : parsed.hostname.replace(/^www\./, '')
  } catch {
    return u
  }
}

/** A title for an address nobody has named yet: the file name, or the host. */
export function titleFromAddress(url: string): string {
  const u = url.trim()
  const last = u.split(/[\\/?#]+/).filter(Boolean).pop()
  if (isPath(u)) return last ?? u
  try {
    const parsed = new URL(/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`)
    const tail = parsed.pathname.split('/').filter(Boolean).pop()
    if (!tail) return parsed.hostname.replace(/^www\./, '')
    const name = decodeURIComponent(tail)
    // a file keeps its real name; a page name such as /docs/travel-policy reads better with spaces
    return /\.[A-Za-z0-9]{2,5}$/.test(name) ? name : name.replace(/[-_]+/g, ' ')
  } catch {
    return last ?? u
  }
}
