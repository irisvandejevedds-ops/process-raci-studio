// Small building blocks: dialogs, menus, messages, and the confirm/prompt helpers the rest of the app calls.
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon, type IconName } from './icons'

// ---- Dialog ----

export function Dialog(props: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: 'small' | 'medium' | 'large'; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const onClose = useRef(props.onClose)
  onClose.current = props.onClose
  useEffect(() => {
    const d = ref.current!
    let alive = true
    const closed = () => alive && onClose.current()
    d.addEventListener('close', closed)
    if (!d.open) d.showModal()
    // React's autoFocus runs before the dialog is open and is lost, so a field asks for focus with data-autofocus instead
    d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      alive = false
      d.removeEventListener('close', closed)
      if (d.open) d.close()
    }
  }, [])
  return (
    <dialog ref={ref} className={`dlg ${props.size ?? 'medium'} ${props.className ?? ''}`} aria-labelledby={id} onMouseDown={(e) => e.target === ref.current && ref.current!.close()}>
      <div className="dlg-box">
        <header className="dlg-head">
          <h2 id={id}>{props.title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="close" /></button>
        </header>
        <div className="dlg-body">{props.children}</div>
        {props.footer && <footer className="dlg-foot">{props.footer}</footer>}
      </div>
    </dialog>
  )
}

// ---- Menu ----

export type MenuItem =
  | { label: string; icon?: IconName; onSelect: () => void; disabled?: boolean; danger?: boolean; checked?: boolean; hint?: string }
  | { header: string }
  | 'sep'

export function Menu(props: { label: string; icon?: IconName; text?: string; items: MenuItem[]; align?: 'start' | 'end'; className?: string; caret?: boolean; title?: string }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number; max: number }>({ top: 0, max: 400 })
  const btn = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    const below = window.innerHeight - r.bottom - 12
    const above = r.top - 12
    const up = below < 220 && above > below
    setPos({
      top: up ? Math.max(8, r.top - Math.min(above, 460) - 4) : r.bottom + 4,
      ...(props.align === 'end' ? { right: Math.max(8, window.innerWidth - r.right) } : { left: Math.max(8, Math.min(r.left, window.innerWidth - 240)) }),
      max: Math.max(160, Math.min(up ? above : below, 460)),
    })
  }, [open, props.align])
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => !list.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') (setOpen(false), btn.current?.focus())
    }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', key)
    window.addEventListener('resize', () => setOpen(false), { once: true })
    list.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
  }
  return (
    <>
      <button ref={btn} className={props.className ?? (props.text ? 'btn' : 'icon-btn')} aria-label={props.label} title={props.title ?? props.label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {props.icon && <Icon name={props.icon} />}
        {props.text && <span>{props.text}</span>}
        {props.caret && <Icon name="chevronDown" size={14} />}
      </button>
      {open && (
        <div ref={list} className="menu" role="menu" style={{ top: pos.top, left: pos.left, right: pos.right, maxHeight: pos.max }} onKeyDown={move}>
          {props.items.map((it, i) =>
            it === 'sep' ? <hr key={i} />
            : 'header' in it ? <div key={i} className="menu-head">{it.header}</div>
            : (
              <button key={i} role="menuitem" className={`menu-item${it.danger ? ' danger' : ''}`} disabled={it.disabled} onClick={() => (setOpen(false), it.onSelect())}>
                <span className="menu-icon">{it.checked ? <Icon name="check" size={16} /> : it.icon ? <Icon name={it.icon} size={16} /> : null}</span>
                <span className="menu-label">{it.label}</span>
                {it.hint && <kbd>{it.hint}</kbd>}
              </button>
            ),
          )}
        </div>
      )}
    </>
  )
}

// ---- Messages, confirm and prompt ----

interface Toast { id: number; text: string; kind: 'info' | 'error' | 'success'; action?: { label: string; run: () => void } }
export interface ConfirmOptions { title: string; body?: ReactNode; actions: { label: string; value: string; danger?: boolean; primary?: boolean }[] }
export interface PromptOptions { title: string; label: string; value?: string; ok?: string; hint?: ReactNode; select?: boolean; validate?: (v: string) => string | undefined }

interface Kit {
  toast: (text: string, kind?: Toast['kind'], action?: Toast['action']) => void
  confirm: (o: ConfirmOptions) => Promise<string>
  prompt: (o: PromptOptions) => Promise<string | null>
}
const KitContext = createContext<Kit>({ toast: () => {}, confirm: async () => 'cancel', prompt: async () => null })
export const useKit = () => useContext(KitContext)

export function KitProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [ask, setAsk] = useState<{ o: ConfirmOptions; done: (v: string) => void } | null>(null)
  const [query, setQuery] = useState<{ o: PromptOptions; done: (v: string | null) => void } | null>(null)
  const next = useRef(1)
  const box = useRef<HTMLDivElement>(null)
  // toasts live in the browser's top layer, so they show above an open dialog too
  useEffect(() => {
    const el = box.current as (HTMLElement & { showPopover?: () => void; hidePopover?: () => void }) | null
    if (!el?.showPopover) return
    try {
      const shown = el.matches(':popover-open')
      if (shown) el.hidePopover?.()
      if (toasts.length) el.showPopover()
    } catch {
      /* older browsers: the toasts simply show in the page */
    }
  }, [toasts])
  const toast = useCallback<Kit['toast']>((text, kind = 'info', action) => {
    const id = next.current++
    setToasts((t) => [...t.slice(-3), { id, text, kind, action }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' || action ? 8000 : 4000)
  }, [])
  const confirm = useCallback<Kit['confirm']>((o) => new Promise((res) => setAsk({ o, done: res })), [])
  const prompt = useCallback<Kit['prompt']>((o) => new Promise((res) => setQuery({ o, done: res })), [])
  const kit = useMemo(() => ({ toast, confirm, prompt }), [toast, confirm, prompt])
  return (
    <KitContext.Provider value={kit}>
      {children}
      <div ref={box} className="toasts" role="status" aria-live="polite" {...{ popover: 'manual' }}>
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <span>{t.text}</span>
            {t.action && <button className="link" onClick={() => (t.action!.run(), setToasts((x) => x.filter((y) => y.id !== t.id)))}>{t.action.label}</button>}
            <button className="icon-btn small" aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}><Icon name="close" size={14} /></button>
          </div>
        ))}
      </div>
      {ask && <ConfirmDialog o={ask.o} done={(v) => (setAsk(null), ask.done(v))} />}
      {query && <PromptDialog o={query.o} done={(v) => (setQuery(null), query.done(v))} />}
    </KitContext.Provider>
  )
}

function ConfirmDialog({ o, done }: { o: ConfirmOptions; done: (v: string) => void }) {
  const answered = useRef(false)
  const answer = (v: string) => {
    if (answered.current) return
    answered.current = true
    done(v)
  }
  return (
    <Dialog
      title={o.title}
      size="small"
      onClose={() => answer('cancel')}
      footer={o.actions.map((a) => (
        <button key={a.value} className={`btn${a.primary ? ' primary' : ''}${a.danger ? ' danger' : ''}`} onClick={() => answer(a.value)} data-autofocus={a.primary || undefined}>{a.label}</button>
      ))}
    >
      {o.body}
    </Dialog>
  )
}

function PromptDialog({ o, done }: { o: PromptOptions; done: (v: string | null) => void }) {
  const [value, setValue] = useState(o.value ?? '')
  const answered = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const problem = o.validate?.(value)
  const finish = (v: string | null) => {
    if (answered.current) return
    answered.current = true
    done(v)
  }
  useEffect(() => {
    input.current?.focus()
    if (o.select !== false) input.current?.select()
  }, [o.select])
  return (
    <Dialog
      title={o.title}
      size="small"
      onClose={() => finish(null)}
      footer={
        <>
          <button className="btn" onClick={() => finish(null)}>Cancel</button>
          <button className="btn primary" disabled={!!problem} onClick={() => finish(value)}>{o.ok ?? 'OK'}</button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), !problem && finish(value))}>
        <label className="field">
          <span>{o.label}</span>
          <input ref={input} value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        {problem && <p className="problem">{problem}</p>}
        {o.hint && <p className="hint">{o.hint}</p>}
      </form>
    </Dialog>
  )
}

/** True on screens wide enough for the explorer and the matrix beside the diagram. */
export function useWide(min = 860) {
  const query = `(min-width: ${min}px)`
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return wide
}

/** Copies text to the clipboard. Falls back to the old way where the clipboard API is blocked (for example inside a frame). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.appendChild(area)
    area.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    area.remove()
    return ok
  }
}

/** Offers text or a blob as a file download. */
export function download(name: string, data: string | Blob, mime = 'text/plain'): void {
  const blob = typeof data === 'string' ? new Blob([data], { type: `${mime};charset=utf-8` }) : data
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** "1 step", "2 steps". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
