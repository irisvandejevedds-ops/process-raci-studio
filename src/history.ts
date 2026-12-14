// Undo and redo for the open process. Every edit makes a new immutable file, so a history is just a list of them.
import { useCallback, useMemo, useReducer } from 'react'

interface State<T> { past: T[]; present: T; future: T[]; key?: string; at: number }
type Action<T> =
  | { type: 'set'; fn: (prev: T) => T; key?: string; now: number }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; value: T }

const LIMIT = 200
/** Edits to the same field within this many milliseconds count as one undo step. */
const MERGE_MS = 900

function reducer<T>(s: State<T>, a: Action<T>): State<T> {
  switch (a.type) {
    case 'set': {
      const next = a.fn(s.present)
      if (next === s.present) return s
      if (a.key && a.key === s.key && a.now - s.at < MERGE_MS) return { ...s, present: next, at: a.now }
      return { past: [...s.past, s.present].slice(-LIMIT), present: next, future: [], key: a.key, at: a.now }
    }
    case 'undo':
      return s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future], key: undefined, at: 0 } : s
    case 'redo':
      return s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1), key: undefined, at: 0 } : s
    case 'reset':
      return { past: [], present: a.value, future: [], key: undefined, at: 0 }
  }
}

export function useHistory<T>(initial: T) {
  const [s, dispatch] = useReducer(reducer<T>, { past: [], present: initial, future: [], at: 0 })
  const set = useCallback((fn: (prev: T) => T, key?: string) => dispatch({ type: 'set', fn, key, now: Date.now() }), [])
  const undo = useCallback(() => dispatch({ type: 'undo' }), [])
  const redo = useCallback(() => dispatch({ type: 'redo' }), [])
  const reset = useCallback((value: T) => dispatch({ type: 'reset', value }), [])
  return useMemo(
    () => ({ value: s.present, set, undo, redo, reset, canUndo: s.past.length > 0, canRedo: s.future.length > 0 }),
    [s.present, s.past.length, s.future.length, set, undo, redo, reset],
  )
}
