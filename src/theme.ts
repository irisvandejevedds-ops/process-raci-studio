// Colours and corners. Pure: settings go in, CSS custom properties come out.
// styles.css holds the same defaults as a fallback before the script runs; a unit test keeps the two in step.

export type Corners = 'sharp' | 'soft' | 'round'
export const CORNER_OPTIONS: [Corners, string][] = [['sharp', 'Sharp'], ['soft', 'Slightly rounded'], ['round', 'Rounded']]

/** The five radii every card, chip, button and shape takes its corners from. */
export const RADII: Record<Corners, Record<string, string>> = {
  sharp: { '--radius': '0', '--radius-sm': '0', '--radius-lg': '0', '--radius-pill': '0', '--radius-circle': '0' },
  soft: { '--radius': '4px', '--radius-sm': '2px', '--radius-lg': '6px', '--radius-pill': '10px', '--radius-circle': '50%' },
  round: { '--radius': '8px', '--radius-sm': '6px', '--radius-lg': '12px', '--radius-pill': '29px', '--radius-circle': '50%' },
}

export type Mode = 'light' | 'dark'
export type Colors = Record<string, string>

export interface TokenInfo { id: string; label: string; group: string; hint?: string }
/** Every colour a person can change. The id is the CSS custom property without the leading dashes. */
export const TOKENS: TokenInfo[] = [
  { id: 'bg', label: 'Page background', group: 'Page' },
  { id: 'surface', label: 'Cards, panels and dialogs', group: 'Page' },
  { id: 'surface-2', label: 'Raised areas and headers', group: 'Page' },
  { id: 'ink', label: 'Text', group: 'Text' },
  { id: 'muted', label: 'Quiet text', group: 'Text' },
  { id: 'accent', label: 'Accent: buttons, links, selection', group: 'Accent' },
  { id: 'line', label: 'Borders', group: 'Lines' },
  { id: 'line-soft', label: 'Faint dividers', group: 'Lines' },
  { id: 'canvas', label: 'Diagram background', group: 'Diagram' },
  { id: 'dots', label: 'Diagram dots', group: 'Diagram' },
  { id: 'lane', label: 'Lane', group: 'Diagram' },
  { id: 'lane-odd', label: 'Every other lane', group: 'Diagram' },
  { id: 'edge', label: 'Link lines', group: 'Diagram' },
  { id: 'R', label: 'Responsible', group: 'RACI letters' },
  { id: 'A', label: 'Accountable', group: 'RACI letters' },
  { id: 'C', label: 'Consulted', group: 'RACI letters' },
  { id: 'I', label: 'Informed', group: 'RACI letters' },
  { id: 'warn', label: 'Problems', group: 'Status' },
  { id: 'ok', label: 'All clear and start', group: 'Status' },
  { id: 'amber', label: 'Warnings and end', group: 'Status' },
  { id: 'wip', label: 'Changes still in progress', group: 'Versions', hint: 'Shown on changes in a version that has not been published, or on a branch that is not main' },
  { id: 'published', label: 'Changes that are published', group: 'Versions', hint: 'Shown on changes in a version that has been published' },
]

/** The built-in look, as styles.css has it. */
export const BASE: Record<Mode, Colors> = {
  light: {
    bg: '#f1f4f7', surface: '#ffffff', 'surface-2': '#f6f8fa', ink: '#16202a', muted: '#556473', line: '#d2dae1', 'line-soft': '#e4e9ee',
    warn: '#b3261e', amber: '#a15c00', ok: '#17794a', R: '#1f5fbf', A: '#9a4d00', C: '#6a46a8', I: '#55626e',
    canvas: '#f7f9fb', dots: '#cfd8e0', lane: '#f6f8fa', 'lane-odd': '#ecf0f4', edge: '#6d7c8a',
    wip: '#c62828', published: '#1b873f',
  },
  dark: {
    bg: '#0e1419', surface: '#172029', 'surface-2': '#1c2731', ink: '#e5ecf2', muted: '#95a6b4', line: '#2f3e4b', 'line-soft': '#243240',
    warn: '#ff8f86', amber: '#f0b35a', ok: '#62d394', R: '#86b4ff', A: '#ffb265', C: '#c6abff', I: '#aebdca',
    canvas: '#111920', dots: '#2a3845', lane: '#131c24', 'lane-odd': '#18232d', edge: '#8b9cab',
    wip: '#ff7b72', published: '#5fd48a',
  },
}

/** The accent colours of the six swatches, as the light theme shows them. Dark mode lightens them. */
export const ACCENT_BASE: Record<string, string> = {
  teal: '#0b6e75', blue: '#2563b0', violet: '#6b46c1', rose: '#be3a62', amber: '#a35a00', green: '#1f7a3d',
}

export interface Preset { id: string; name: string; note: string; light: Colors; dark: Colors }
export const PRESETS: Preset[] = [
  { id: 'studio', name: 'Studio', note: 'The default look', light: {}, dark: {} },
  {
    id: 'paper', name: 'Paper', note: 'Warm and quiet',
    light: { bg: '#f4efe6', surface: '#fffdf8', 'surface-2': '#f8f3ea', ink: '#2b2118', muted: '#66584a', line: '#d9cfbf', 'line-soft': '#e8e0d2', canvas: '#faf6ee', dots: '#d8cdb8', lane: '#f8f3ea', 'lane-odd': '#efe7d8', edge: '#85755f', accent: '#9a4a1c' },
    dark: { bg: '#1a1612', surface: '#241f19', 'surface-2': '#2b251e', ink: '#efe6d8', muted: '#b0a18c', line: '#3d352b', 'line-soft': '#31291f', canvas: '#1d1914', dots: '#3a3226', lane: '#1f1a15', 'lane-odd': '#251f19', edge: '#a8987f', accent: '#e0955f' },
  },
  {
    id: 'slate', name: 'Slate', note: 'Neutral greys',
    light: { bg: '#eceef1', surface: '#ffffff', 'surface-2': '#f3f4f6', ink: '#1b1f24', muted: '#566070', line: '#cfd3d9', 'line-soft': '#e1e4e8', canvas: '#f4f5f7', dots: '#cdd1d7', lane: '#f3f4f6', 'lane-odd': '#e8eaed', edge: '#6a727d', accent: '#3b4a5c' },
    dark: { bg: '#121418', surface: '#1b1e23', 'surface-2': '#21252b', ink: '#e6e8eb', muted: '#9aa1ab', line: '#343a42', 'line-soft': '#2a2f36', canvas: '#15181c', dots: '#2c3138', lane: '#171a1f', 'lane-odd': '#1c2025', edge: '#8c939d', accent: '#9db2cc' },
  },
  {
    id: 'forest', name: 'Forest', note: 'Soft greens',
    light: { bg: '#eef2ec', surface: '#fcfdfb', 'surface-2': '#f3f6f1', ink: '#18221a', muted: '#516056', line: '#cfd8cc', 'line-soft': '#e0e7dd', canvas: '#f5f8f3', dots: '#cbd6c7', lane: '#f3f6f1', 'lane-odd': '#e8eee5', edge: '#667a6b', accent: '#1f6f43' },
    dark: { bg: '#0f1511', surface: '#172019', 'surface-2': '#1d2820', ink: '#e4ece5', muted: '#97aa9c', line: '#2f4033', 'line-soft': '#24332a', canvas: '#121a14', dots: '#2a3a2e', lane: '#131b15', 'lane-odd': '#18221b', edge: '#87a08c', accent: '#7fd0a0' },
  },
  {
    id: 'contrast', name: 'High contrast', note: 'Black, white and strong lines',
    light: { bg: '#ffffff', surface: '#ffffff', 'surface-2': '#f0f0f0', ink: '#000000', muted: '#2e2e2e', line: '#000000', 'line-soft': '#6b6b6b', canvas: '#ffffff', dots: '#b5b5b5', lane: '#ffffff', 'lane-odd': '#ebebeb', edge: '#000000', accent: '#0033cc', R: '#0033cc', A: '#8a3900', C: '#5b2a9c', I: '#222222', warn: '#a00000', ok: '#005a2b', amber: '#7a4400' },
    dark: { bg: '#000000', surface: '#000000', 'surface-2': '#121212', ink: '#ffffff', muted: '#dddddd', line: '#ffffff', 'line-soft': '#a0a0a0', canvas: '#000000', dots: '#444444', lane: '#000000', 'lane-odd': '#161616', edge: '#ffffff', accent: '#ffd400', R: '#7fb0ff', A: '#ffb36b', C: '#d2b8ff', I: '#e0e0e0', warn: '#ff8080', ok: '#6be39d', amber: '#ffc05a' },
  },
]

export const presetById = (id: string): Preset => PRESETS.find((p) => p.id === id) ?? PRESETS[0]

// ---- colour maths ----

export const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v)

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const toHex = (c: number[]) => `#${c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')}`

/** Share of `a` in the result, like CSS color-mix(in srgb, a 55%, b). */
export function mix(a: string, b: string, shareOfA: number): string {
  const x = rgb(a)
  const y = rgb(b)
  return toHex(x.map((v, i) => v * shareOfA + y[i] * (1 - shareOfA)))
}

function luminance(hex: string): number {
  const lin = rgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

/** WCAG contrast ratio, 1 to 21. Text needs 4.5 or more. */
export function contrast(a: string, b: string): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** Text colour for use on a given background: white or near-black, whichever reads better. */
export const inkOn = (bg: string) => (contrast(bg, '#ffffff') >= contrast(bg, '#0c1318') ? '#ffffff' : '#0c1318')

// ---- resolving a look ----

export interface Look {
  corners: Corners
  /** The accent swatch chosen in Settings; a colour set by hand wins over it */
  accent: string
  palette: string
  colors: Record<Mode, Colors>
}

/** The accent a swatch gives in a mode: dark mode lightens it. */
export function swatchAccent(name: string, mode: Mode): string {
  const base = ACCENT_BASE[name] ?? ACCENT_BASE.teal
  return mode === 'dark' ? mix(base, '#ffffff', 0.55) : base
}

/** All colours in effect for a mode: the built-in look, then the preset, then what the person changed. */
export function effectiveColors(look: Pick<Look, 'accent' | 'palette' | 'colors'>, mode: Mode): Colors {
  const out: Colors = { ...BASE[mode], accent: swatchAccent(look.accent, mode) }
  Object.assign(out, presetById(look.palette)[mode], look.colors[mode] ?? {})
  for (const k of Object.keys(out)) if (!isHex(out[k])) delete out[k]
  return out
}

/** Only what differs from the built-in look, as CSS custom properties to put on <html>. */
export function themeVars(look: Look, mode: Mode): Record<string, string> {
  const vars: Record<string, string> = { ...RADII[look.corners] }
  const now = effectiveColors(look, mode)
  const base = { ...BASE[mode], accent: swatchAccent(look.accent, mode) }
  const custom = look.palette !== 'studio' || Object.keys(look.colors[mode] ?? {}).length > 0
  for (const [k, v] of Object.entries(now)) {
    if (k === 'accent') continue
    if (v.toLowerCase() !== base[k as keyof typeof base]?.toLowerCase()) vars[`--${k}`] = v
  }
  const accentChanged = now.accent.toLowerCase() !== base.accent.toLowerCase() || custom && !!presetById(look.palette)[mode].accent
  if (accentChanged) {
    vars['--accent-base'] = now.accent
    vars['--accent'] = now.accent
    vars['--accent-ink'] = inkOn(now.accent)
  }
  return vars
}

export interface ContrastNote { what: string; ratio: number }
/** Pairs that are hard to read, so the colour editor can say so. */
export function contrastNotes(colors: Colors): ContrastNote[] {
  const pairs: [string, string, string][] = [
    ['Text on cards', 'ink', 'surface'],
    ['Text on the page', 'ink', 'bg'],
    ['Quiet text on cards', 'muted', 'surface'],
    ['Accent on cards', 'accent', 'surface'],
  ]
  const out: ContrastNote[] = []
  for (const [what, a, b] of pairs) {
    if (!colors[a] || !colors[b]) continue
    const ratio = contrast(colors[a], colors[b])
    if (ratio < (a === 'accent' ? 3 : 4.5)) out.push({ what, ratio: Math.round(ratio * 10) / 10 })
  }
  return out
}
