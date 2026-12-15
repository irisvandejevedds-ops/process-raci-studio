import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { RuleConfig } from './validate'

export type Theme = 'system' | 'light' | 'dark'
export type Accent = 'teal' | 'blue' | 'violet' | 'rose' | 'amber' | 'green'
export const ACCENTS: Accent[] = ['teal', 'blue', 'violet', 'rose', 'amber', 'green']

export interface Settings {
  theme: Theme
  accent: Accent
  density: 'comfortable' | 'compact'
  textSize: 'normal' | 'large'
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
  /** the name put on comments written here */
  author?: string
}

export const DEFAULTS: Settings = {
  theme: 'system',
  accent: 'teal',
  density: 'comfortable',
  textSize: 'normal',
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
    return { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) }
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
    el.dataset.text = settings.textSize
  }, [settings])
  const value = useMemo(() => ({ settings, set, reset }), [settings, set, reset])
  return createElement(SettingsContext.Provider, { value }, children)
}

export const useSettings = () => useContext(SettingsContext)
