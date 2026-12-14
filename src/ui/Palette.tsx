// The command palette: type to find a step or run a command.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon, type IconName } from './icons'
import { Dialog } from './kit'

export interface Command {
  id: string
  label: string
  /** shortcut, shown on the right */
  hint?: string
  icon?: IconName
  /** extra words that should also find this command */
  words?: string
  disabled?: boolean
  run(): void
}

export interface StepHit { id: string; label: string; lane?: string }

/** Every typed word has to be found. A word in the name counts for more than one only in the extra words, so a command's own name comes first. */
function score(text: string, words: string[], extra = ''): number {
  const t = text.toLowerCase()
  const x = extra.toLowerCase()
  let total = 0
  for (const w of words) {
    const at = t.indexOf(w)
    if (at >= 0) total += at === 0 || t[at - 1] === ' ' ? 4 : 3
    else if (x.includes(w)) total += 1
    else return -1
  }
  return total
}

export function Palette(props: { commands: Command[]; steps: StepHit[]; onStep(id: string): void; onClose(): void }) {
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const list = useRef<HTMLUListElement>(null)

  const results = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const rank = <T,>(items: T[], text: (t: T) => string, extra: (t: T) => string = () => '') =>
      items
        .map((item) => ({ item, s: words.length ? score(text(item), words, extra(item)) : 0 }))
        .filter((x) => x.s >= 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.item)
    const cmds = rank(props.commands.filter((c) => !c.disabled), (c) => c.label, (c) => c.words ?? '').slice(0, words.length ? 10 : 14)
    const steps = words.length ? rank(props.steps, (s) => s.label, (s) => s.lane ?? '').slice(0, 8) : []
    return [
      ...steps.map((s) => ({ key: `s:${s.id}`, label: s.label || 'Untitled step', sub: s.lane ? `Step in ${s.lane}` : 'Step', icon: 'file' as IconName, run: () => props.onStep(s.id) })),
      ...cmds.map((c) => ({ key: `c:${c.id}`, label: c.label, sub: c.hint, icon: c.icon ?? ('chevronRight' as IconName), run: c.run })),
    ]
  }, [q, props])

  useEffect(() => {
    setAt(0)
  }, [q])
  // not returned: some browsers give scrollIntoView a return value, and React would take it for a clean-up function
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' })
  }, [at])

  const go = (i: number) => {
    const r = results[i]
    if (!r) return
    props.onClose()
    // let the dialog finish closing before the command opens another one
    setTimeout(r.run, 30)
  }

  return (
    <Dialog title="Find a step or run a command" onClose={props.onClose} className="palette" size="small">
      <input
        className="palette-input"
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={results[at] ? `pal-${at}` : undefined}
        data-autofocus
        aria-label="Find a step or run a command"
        placeholder="Type a step name or a command…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') (e.preventDefault(), setAt((a) => Math.min(results.length - 1, a + 1)))
          else if (e.key === 'ArrowUp') (e.preventDefault(), setAt((a) => Math.max(0, a - 1)))
          else if (e.key === 'Enter') (e.preventDefault(), go(at))
        }}
      />
      <ul id="palette-list" ref={list} role="listbox" className="palette-list">
        {results.map((r, i) => (
          <li key={r.key} id={`pal-${i}`} role="option" aria-selected={i === at} className={i === at ? 'on' : ''} onMouseMove={() => setAt(i)} onClick={() => go(i)}>
            <Icon name={r.icon} size={16} />
            <span className="pal-label">{r.label}</span>
            {r.sub && <span className="pal-sub">{r.sub}</span>}
          </li>
        ))}
        {!results.length && <li className="pal-none">Nothing matches “{q}”.</li>}
      </ul>
    </Dialog>
  )
}
