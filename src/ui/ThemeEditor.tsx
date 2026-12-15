// Settings for how the studio looks: corners, a colour set, and every colour by hand.
import { useState } from 'react'
import { activeMode, type Settings } from '../settings'
import { BASE, CORNER_OPTIONS, PRESETS, TOKENS, contrastNotes, effectiveColors, isHex, presetById, type Mode } from '../theme'
import { Row, Seg } from './Dialogs'

export const hasLookChanges = (s: Settings) => s.palette !== 'studio' || Object.keys(s.colors.light).length > 0 || Object.keys(s.colors.dark).length > 0

/** The corners and colour-set rows, shown with the other appearance settings. */
export function LookRows({ s, set }: { s: Settings; set(patch: Partial<Settings>): void }) {
  return (
    <>
      <Row label="Corners"><Seg label="Corners" value={s.corners} onChange={(corners) => set({ corners })} options={CORNER_OPTIONS} /></Row>
      <Row label="Colour set">
        <div className="presets" role="radiogroup" aria-label="Colour set">
          {PRESETS.map((p) => {
            const mode: Mode = activeMode(s.theme)
            const c = { ...BASE[mode], ...p[mode] }
            const accent = p[mode].accent
            return (
              <button key={p.id} role="radio" aria-checked={s.palette === p.id} className={`preset${s.palette === p.id ? ' on' : ''}`} onClick={() => set({ palette: p.id })} title={p.note}>
                <span className="preset-chips" aria-hidden="true">
                  <i style={{ background: c.bg }} />
                  <i style={{ background: c.surface }} />
                  <i style={{ background: c['lane-odd'] }} />
                  <i style={{ background: c.ink }} />
                  <i style={{ background: accent ?? 'var(--accent)' }} />
                </span>
                <span className="preset-name">{p.name}</span>
              </button>
            )
          })}
        </div>
      </Row>
    </>
  )
}

/** One colour: a picker, the hex value to type, and a way back to what it was. */
function ColorField(props: { label: string; value: string; changed: boolean; onChange(v: string): void; onReset(): void }) {
  const [text, setText] = useState(props.value)
  const [shown, setShown] = useState(props.value)
  if (shown !== props.value) {
    setShown(props.value)
    setText(props.value)
  }
  return (
    <div className="color-field">
      <input type="color" aria-label={props.label} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
      <span className="color-name">{props.label}</span>
      <input
        className="hex"
        aria-label={`${props.label}, hex value`}
        spellCheck={false}
        maxLength={7}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          if (isHex(e.target.value)) props.onChange(e.target.value.toLowerCase())
        }}
        onBlur={() => setText(props.value)}
      />
      <button className="btn small" disabled={!props.changed} onClick={props.onReset} aria-label={`Reset ${props.label}`}>Reset</button>
    </div>
  )
}

/** Every colour, for light or dark. Only what was changed is kept in the settings. */
export function ColorEditor({ s, set }: { s: Settings; set(patch: Partial<Settings>): void }) {
  const [mode, setMode] = useState<Mode>(activeMode(s.theme))
  const now = effectiveColors(s, mode)
  const mine = s.colors[mode]
  const notes = contrastNotes(now)
  const change = (id: string, value: string) => set({ colors: { ...s.colors, [mode]: { ...mine, [id]: value } } })
  const reset = (id: string) => {
    const rest = { ...mine }
    delete rest[id]
    set({ colors: { ...s.colors, [mode]: rest } })
  }
  const groups = [...new Set(TOKENS.map((t) => t.group))]
  return (
    <details className="colors">
      <summary>Customise colours{hasLookChanges(s) ? ' · changed' : ''}</summary>
      <div className="colors-body">
        <Row label="Editing"><Seg<Mode> label="Colours to edit" value={mode} onChange={setMode} options={[['light', 'Light colours'], ['dark', 'Dark colours']] as const} /></Row>
        {mode !== activeMode(s.theme) && <p className="hint">These are the {mode} colours. They show when the theme is {mode}{s.theme === 'system' ? ', or when your device is' : ''}: change Theme above to see them.</p>}
        {notes.length > 0 && (
          <p className="notice small" role="status">
            Hard to read: {notes.map((n) => `${n.what} (${n.ratio}:1)`).join(', ')}. Text should reach 4.5:1.
          </p>
        )}
        {groups.map((g) => (
          <fieldset key={g} className="color-group">
            <legend>{g}</legend>
            {TOKENS.filter((t) => t.group === g).map((t) => (
              <ColorField key={t.id} label={t.label} value={now[t.id]} changed={t.id in mine} onChange={(v) => change(t.id, v)} onReset={() => reset(t.id)} />
            ))}
          </fieldset>
        ))}
        <p className="hint">Colours you change are kept on top of the {presetById(s.palette).name} set.</p>
        <button className="btn" disabled={!hasLookChanges(s)} onClick={() => set({ palette: 'studio', colors: { light: {}, dark: {} } })}>Reset colours to the Studio set</button>
      </div>
    </details>
  )
}
