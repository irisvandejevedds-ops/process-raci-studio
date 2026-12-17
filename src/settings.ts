import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { RuleConfig } from './validate'
import type { LegendItem } from './types'

export type Theme = 'system' | 'light' | 'dark'
export type Accent = 'teal' | 'blue' | 'violet' | 'rose' | 'amber' | 'green'
export const ACCENTS: Accent[] = ['teal', 'blue', 'violet', 'rose', 'amber', 'green']

export interface Settings {
  theme: Theme
  accent: Accent
  density: 'comfortable' | 'compact'
  /** the size of the app's own text, in percent */
  textSize: number
  /** the size of the text on blocks in pixels, or fitted to each process */
  blockText: number | 'auto'
  edgeStyle: 'smoothstep' | 'bezier' | 'straight'
  /** what a step shows beneath its name on the diagram */
  nodeDetail: 'none' | 'responsible' | 'raci'
  snap: boolean
  minimap: boolean
  autosave: boolean
  askCommitMessage: boolean
  matrixOrder: 'flow' | 'file'
  showImportable: boolean
  rules: RuleConfig
  /** the explorer on the left and the matrix panel on the right; undefined means "decide from the screen width" */
  drawer?: boolean
  panel: boolean
  panelWidth: number
  /** the file list's width */
  explorerWidth: number
  /** the comments panel beside the side panel; undefined means "open when the window is wide" */
  comments?: boolean
  commentsWidth: number
  lastPath?: string
  /** the legend new processes start with; undefined means the one that comes with the app */
  defaultLegend?: LegendItem[]
  /** the name put on comments written here */
  author?: string
}

export const DEFAULTS: Settings = {
  theme: 'system',
  accent: 'teal',
  density: 'comfortable',
  textSize: 100,
  blockText: 'auto',
  edgeStyle: 'smoothstep',
  nodeDetail: 'responsible',
  snap: false,
  minimap: false,
  autosave: true,
  askCommitMessage: true,
  matrixOrder: 'flow',
  showImportable: true,
  rules: {},
  panel: true,
  panelWidth: 460,
  explorerWidth: 280,
  commentsWidth: 340,
}

const KEY = 'raci.settings.v1'

function read(): Settings {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? '{}')
    const all = { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) }
    // saved before text size was a number
    if (typeof all.textSize !== 'number') all.textSize = all.textSize === 'large' ? 118 : 100
    return all
  } catch {
    return DEFAULTS
  }
}

interface Ctx { settings: Settings; set: (patch: Partial<Settings>) => void; reset: () => void }
const SettingsContext = createContext<Ctx>({ settings: DEFAULTS, set: () => {}, reset: () => {} })

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(read)
  const set = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), [])
  const reset = useCallback(() => setSettings({ ...DEFAULTS }), [])
  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(settings))
    } catch {
      /* storage may be blocked; settings then last for this visit only */
    }
    const el = document.documentElement
    if (settings.theme === 'system') delete el.dataset.theme
    else el.dataset.theme = settings.theme
    el.dataset.accent = settings.accent
    el.dataset.density = settings.density
    el.style.fontSize = settings.textSize === 100 ? '' : `${(14 * settings.textSize) / 100}px`
  }, [settings])
  const value = useMemo(() => ({ settings, set, reset }), [settings, set, reset])
  return createElement(SettingsContext.Provider, { value }, children)
}

export const useSettings = () => useContext(SettingsContext)
