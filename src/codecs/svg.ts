// The diagram as a standalone SVG picture (and, in the browser, a PNG made from it).
import { NODE_H, NODE_W, layout, sides } from '../layout'
import type { Point, ProcessFile } from '../types'

export interface SvgOptions {
  theme?: 'light' | 'dark'
  /** print the process name above the diagram */
  title?: boolean
}

const PALETTE = {
  light: { bg: '#ffffff', lane: '#f4f6f8', odd: '#e9eef2', line: '#c5cfd8', ink: '#17212b', muted: '#576573', node: '#ffffff', accent: '#0b6e75' },
  dark: { bg: '#11171d', lane: '#161e26', odd: '#1b2530', line: '#31404d', ink: '#e6edf3', muted: '#9babb8', node: '#1a232c', accent: '#55c5cb' },
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Breaks a label into at most `lines` lines of about `chars` characters. */
export function wrap(text: string, chars = 18, lines = 3): string[] {
  const out: string[] = []
  let cur = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = word.length > chars ? `${word.slice(0, chars - 1)}…` : word
    if (!cur) cur = w
    else if ((cur + ' ' + w).length <= chars) cur += ' ' + w
    else (out.push(cur), (cur = w))
  }
  if (cur) out.push(cur)
  if (out.length > lines) {
    out.length = lines
    out[lines - 1] = out[lines - 1].replace(/.{0,2}$/, '…')
  }
  return out.length ? out : ['']
}

/** Path of an edge between two step corners, with rounded bends, and a point to hang its label on. */
export function route(src: Point, tgt: Point): { d: string; mid: Point } {
  const s = sides(src, tgt)
  const R = 10
  if (s.from === 'r') {
    const sx = src.x + NODE_W, sy = src.y + NODE_H / 2, tx = tgt.x, ty = tgt.y + NODE_H / 2
    if (Math.abs(sy - ty) < 1) return { d: `M${sx},${sy} H${tx}`, mid: { x: (sx + tx) / 2, y: sy } }
    const mx = (sx + tx) / 2
    const dir = ty > sy ? 1 : -1
    const r = Math.min(R, Math.abs(ty - sy) / 2, Math.abs(tx - sx) / 2)
    return { d: `M${sx},${sy} H${mx - r} Q${mx},${sy} ${mx},${sy + dir * r} V${ty - dir * r} Q${mx},${ty} ${mx + r},${ty} H${tx}`, mid: { x: mx, y: (sy + ty) / 2 } }
  }
  if (s.from === 't' && s.to === 't') {
    const sx = src.x + NODE_W / 2, sy = src.y, tx = tgt.x + NODE_W / 2, ty = tgt.y
    const top = Math.min(sy, ty) - 22
    const dir = tx < sx ? -1 : 1
    return { d: `M${sx},${sy} V${top + R} Q${sx},${top} ${sx + dir * R},${top} H${tx - dir * R} Q${tx},${top} ${tx},${top + R} V${ty}`, mid: { x: (sx + tx) / 2, y: top } }
  }
  const down = s.from === 'b'
  const sx = src.x + NODE_W / 2, sy = down ? src.y + NODE_H : src.y, tx = tgt.x + NODE_W / 2, ty = down ? tgt.y : tgt.y + NODE_H
  if (Math.abs(sx - tx) < 1) return { d: `M${sx},${sy} V${ty}`, mid: { x: sx, y: (sy + ty) / 2 } }
  const my = (sy + ty) / 2
  const dir = tx > sx ? 1 : -1
  const vd = ty > sy ? 1 : -1
  const r = Math.min(R, Math.abs(tx - sx) / 2, Math.abs(ty - sy) / 2)
  return { d: `M${sx},${sy} V${my - vd * r} Q${sx},${my} ${sx + dir * r},${my} H${tx - dir * r} Q${tx},${my} ${tx},${my + vd * r} V${ty}`, mid: { x: (sx + tx) / 2, y: my } }
}

export function toSvg(file: ProcessFile, opts: SvgOptions = {}): { text: string; width: number; height: number } {
  const c = PALETTE[opts.theme ?? 'light']
  const L = layout(file)
  const pad = 24
  const head = opts.title ? 34 : 0
  const bottomMargin = 16
  const topLoops = 30 // room for links that loop over the top
  const width = Math.ceil(L.width + pad * 2)
  const height = Math.ceil(L.height + pad * 2 + head + topLoops + bottomMargin)
  const font = `font-family="IBM Plex Sans, Segoe UI, Helvetica, Arial, sans-serif"`
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(file.name ?? file.id)}">`,
    `<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c.muted}"/></marker></defs>`,
    `<rect width="100%" height="100%" fill="${c.bg}"/>`,
  ]
  if (opts.title) out.push(`<text x="${pad}" y="${pad + 12}" ${font} font-size="18" font-weight="600" fill="${c.ink}">${esc(file.name ?? file.id)}</text>`)
  out.push(`<g transform="translate(${pad},${pad + head + topLoops})">`)
  L.bands.forEach((b, i) => {
    const color = (file.lanes?.find((l) => l.id === b.id)?.metadata?.color as string | undefined)?.match(/^#[0-9a-f]{3,8}$/i)?.[0]
    out.push(`<rect x="0" y="${b.y}" width="${L.width}" height="${b.h}" fill="${i % 2 ? c.odd : c.lane}"/>`)
    if (color) out.push(`<rect x="0" y="${b.y}" width="${L.width}" height="${b.h}" fill="${color}" fill-opacity="0.16"/>`)
    out.push(`<line x1="0" x2="${L.width}" y1="${b.y + b.h}" y2="${b.y + b.h}" stroke="${c.line}"/>`)
    out.push(`<line x1="28" x2="28" y1="${b.y}" y2="${b.y + b.h}" stroke="${c.line}"/>`)
    out.push(`<text transform="translate(14,${b.y + b.h / 2}) rotate(-90)" text-anchor="middle" dominant-baseline="central" ${font} font-size="12" font-weight="600" fill="${c.muted}">${esc(wrap(b.name, Math.max(8, Math.floor(b.h / 8)), 1)[0])}</text>`)
  })
  for (const e of file.edges) {
    const a = L.at.get(e.source)
    const b = L.at.get(e.target)
    if (!a || !b) continue
    const { d, mid } = route(a, b)
    out.push(`<path d="${d}" fill="none" stroke="${c.muted}" stroke-width="1.5" marker-end="url(#arrow)"/>`)
    const text = e.label ?? e.condition
    if (text) {
      const w = Math.min(120, text.length * 6.4 + 12)
      out.push(`<rect x="${mid.x - w / 2}" y="${mid.y - 9}" width="${w}" height="18" rx="4" fill="${c.bg}" stroke="${c.line}"/>`)
      out.push(`<text x="${mid.x}" y="${mid.y}" text-anchor="middle" dominant-baseline="central" ${font} font-size="11" fill="${c.ink}">${esc(wrap(text, 18, 1)[0])}</text>`)
    }
  }
  for (const n of file.nodes) {
    const p = L.at.get(n.id)!
    const cx = p.x + NODE_W / 2
    const cy = p.y + NODE_H / 2
    if (n.type === 'decision') {
      const pts = [[0.14, 0], [0.86, 0], [1, 0.5], [0.86, 1], [0.14, 1], [0, 0.5]].map(([x, y]) => `${p.x + x * NODE_W},${p.y + y * NODE_H}`).join(' ')
      out.push(`<polygon points="${pts}" fill="${c.node}" stroke="${c.muted}" stroke-width="1.5"/>`)
    } else {
      const rx = n.type === 'start' || n.type === 'end' ? NODE_H / 2 : 6
      out.push(`<rect x="${p.x}" y="${p.y}" width="${NODE_W}" height="${NODE_H}" rx="${rx}" fill="${c.node}" stroke="${n.type === 'end' ? c.ink : c.muted}" stroke-width="${n.type === 'end' ? 2.5 : 1.5}"/>`)
    }
    const lines = wrap(n.label || n.id)
    const first = cy - ((lines.length - 1) * 16) / 2
    out.push(`<text text-anchor="middle" dominant-baseline="central" ${font} font-size="13" font-weight="500" fill="${c.ink}">${lines.map((t, i) => `<tspan x="${cx}" y="${first + i * 16}">${esc(t)}</tspan>`).join('')}</text>`)
  }
  out.push('</g></svg>')
  return { text: out.join('\n') + '\n', width, height }
}
