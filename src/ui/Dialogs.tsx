// Settings, new process, process details and help.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { setProcessInfo, type ProcessFile } from '../model'
import { ACCENTS, activeMode, type Accent, type Settings } from '../settings'
import { presetById } from '../theme'
import type { Template } from '../templates'
import { TEMPLATES } from '../templates'
import { RULES, ruleOn } from '../validate'
import { Icon } from './icons'
import { Dialog } from './kit'
import { ColorEditor, LookRows } from './ThemeEditor'

// ---- small controls ----

export function Seg<T extends string>(props: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange(v: T): void }) {
  return (
    <div className="seg" role="radiogroup" aria-label={props.label}>
      {props.options.map(([v, text]) => (
        <button key={v} role="radio" aria-checked={props.value === v} className={props.value === v ? 'on' : ''} onClick={() => props.onChange(v)}>{text}</button>
      ))}
    </div>
  )
}

export function Switch(props: { checked: boolean; onChange(v: boolean): void; label: string; help?: ReactNode }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <span className="switch-text">
        <span>{props.label}</span>
        {props.help && <small>{props.help}</small>}
      </span>
    </label>
  )
}

export const Row = (props: { label: string; children: ReactNode }) => (
  <div className="setting"><span className="setting-label">{props.label}</span>{props.children}</div>
)

// ---- settings ----

/** True when the colour set, or a colour picked by hand, decides the accent instead of the six swatches. */
const accentOverridden = (s: Settings) => {
  const mode = activeMode(s.theme)
  return !!presetById(s.palette)[mode].accent || 'accent' in s.colors[mode]
}
const omit = (o: Record<string, string>, key: string) => {
  const rest = { ...o }
  delete rest[key]
  return rest
}

export function SettingsDialog(props: { settings: Settings; onChange(patch: Partial<Settings>): void; onReset(): void; section?: 'checks'; onClose(): void }) {
  const { settings: s, onChange: set } = props
  const checks = useRef<HTMLElement>(null)
  useEffect(() => {
    if (props.section === 'checks') checks.current?.scrollIntoView({ block: 'start' })
  }, [props.section])
  return (
    <Dialog title="Settings" onClose={props.onClose} size="medium" footer={<><button className="btn" onClick={props.onReset}>Reset all settings</button><button className="btn primary" onClick={props.onClose}>Done</button></>}>
      <section className="settings">
        <h3>Appearance</h3>
        <Row label="Theme"><Seg label="Theme" value={s.theme} onChange={(theme) => set({ theme })} options={[['system', 'Match device'], ['light', 'Light'], ['dark', 'Dark']]} /></Row>
        <Row label="Accent colour">
          <div className="swatches" role="radiogroup" aria-label="Accent colour">
            {ACCENTS.map((a: Accent) => (
              <button key={a} role="radio" aria-checked={s.accent === a} aria-label={a} className={`swatch ${a}${s.accent === a ? ' on' : ''}`} onClick={() => set({ accent: a })}>{s.accent === a && <Icon name="check" size={14} />}</button>
            ))}
          </div>
          {accentOverridden(s) && <p className="hint">Not in use: the colour set or a colour you picked sets the accent. <button className="link" onClick={() => set({ palette: 'studio', colors: { ...s.colors, [activeMode(s.theme)]: omit(s.colors[activeMode(s.theme)], 'accent') } })}>Use these swatches</button></p>}
        </Row>
        <LookRows s={s} set={set} />
        <ColorEditor s={s} set={set} />
        <Row label="Spacing"><Seg label="Spacing" value={s.density} onChange={(density) => set({ density })} options={[['comfortable', 'Comfortable'], ['compact', 'Compact']]} /></Row>
        <Row label="Text size"><Seg label="Text size" value={s.textSize} onChange={(textSize) => set({ textSize })} options={[['normal', 'Normal'], ['large', 'Large']]} /></Row>

        <h3>Diagram</h3>
        <Row label="Link lines"><Seg label="Link lines" value={s.edgeStyle} onChange={(edgeStyle) => set({ edgeStyle })} options={[['smoothstep', 'Right angles'], ['bezier', 'Curved'], ['straight', 'Straight']]} /></Row>
        <Row label="Under each step"><Seg label="Under each step" value={s.nodeDetail} onChange={(nodeDetail) => set({ nodeDetail })} options={[['none', 'Nothing'], ['responsible', 'Who does it'], ['raci', 'Full RACI']]} /></Row>
        <Switch checked={s.snap} onChange={(snap) => set({ snap })} label="Snap steps to a grid while dragging" />
        <Switch checked={s.minimap} onChange={(minimap) => set({ minimap })} label="Show a small overview map" help="On wide screens." />

        <h3>Saving</h3>
        <Switch checked={s.autosave} onChange={(autosave) => set({ autosave })} label="Save automatically" help="In this browser and in folders on your computer. GitHub always waits for you to commit." />
        <Switch checked={s.askCommitMessage} onChange={(askCommitMessage) => set({ askCommitMessage })} label="Ask for a commit message when saving to GitHub" help="Off: the message is written for you, such as “Update invoice approval”." />

        <h3>Lists</h3>
        <Row label="Matrix order"><Seg label="Matrix order" value={s.matrixOrder} onChange={(matrixOrder) => set({ matrixOrder })} options={[['flow', 'Along the process'], ['file', 'As in the file']]} /></Row>
        <Switch checked={s.showImportable} onChange={(showImportable) => set({ showImportable })} label="List Markdown, Mermaid and CSV files in the file list" help="They open as a new process you can save." />

        <h3 ref={checks as React.RefObject<HTMLHeadingElement>}>Checks</h3>
        <p className="hint">Choose which problems the Problems list and the warning marks look for.</p>
        {(['RACI', 'Map', 'Records'] as const).map((group) => (
          <div key={group} className="rule-group">
            <h4>{group === 'Map' ? 'Diagram' : group === 'Records' ? 'Documents and links' : group}</h4>
            {RULES.filter((r) => r.group === group).map((r) => (
              <Switch key={r.id} checked={ruleOn(s.rules, r.id)} onChange={(on) => set({ rules: { ...s.rules, [r.id]: on } })} label={r.label} help={r.help || undefined} />
            ))}
          </div>
        ))}
        <button className="btn small" onClick={() => set({ rules: {} })}>Back to the usual checks</button>
      </section>
    </Dialog>
  )
}

// ---- new process ----

export function NewDialog(props: { folder?: string; group?: string; onCreate(t: Template, name: string, folder: string): void; onClose(): void }) {
  const [name, setName] = useState('')
  const [tpl, setTpl] = useState(TEMPLATES[0].id)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
  }, [])
  const chosen = TEMPLATES.find((t) => t.id === tpl)!
  const go = () => {
    props.onCreate(chosen, name.trim() || 'New process', props.folder ?? '')
    props.onClose()
  }
  return (
    <Dialog title="New process" onClose={props.onClose} footer={<><button className="btn" onClick={props.onClose}>Cancel</button><button className="btn primary" onClick={go}>Create</button></>}>
      <form onSubmit={(e) => (e.preventDefault(), go())}>
        <label className="field">
          <span>Name</span>
          <input ref={input} id="f-new-name" placeholder="Employee onboarding" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {props.folder && <p className="hint">In the folder <code>{props.folder}</code>.</p>}
        {props.group && <p className="hint">In the group <b>{props.group}</b>.</p>}
        <fieldset className="templates">
          <legend>Start from</legend>
          {TEMPLATES.map((t) => (
            <label key={t.id} className={`template${t.id === tpl ? ' on' : ''}`}>
              <input type="radio" name="template" checked={t.id === tpl} onChange={() => setTpl(t.id)} />
              <b>{t.label}</b>
              <span>{t.description}</span>
            </label>
          ))}
        </fieldset>
      </form>
    </Dialog>
  )
}

// ---- about this process ----

export function InfoDialog(props: { file: ProcessFile; path?: string; storage?: string; onEdit(fn: (f: ProcessFile) => ProcessFile, key?: string): void; onRenameFile?: () => void; onClose(): void }) {
  const { file } = props
  const steps = file.nodes.filter((n) => n.type !== 'start' && n.type !== 'end').length
  return (
    <Dialog title="About this process" onClose={props.onClose} footer={<button className="btn primary" onClick={props.onClose}>Done</button>}>
      <label className="field">
        <span>Name</span>
        <input id="f-info-name" value={file.name ?? ''} placeholder={file.id} onChange={(e) => props.onEdit((f) => setProcessInfo(f, { name: e.target.value }), 'info:name')} />
      </label>
      <label className="field">
        <span>What is this process for?</span>
        <textarea id="f-info-description" rows={4} value={file.description ?? ''} onChange={(e) => props.onEdit((f) => setProcessInfo(f, { description: e.target.value }), 'info:description')} />
      </label>
      <dl className="facts">
        <div><dt>Steps</dt><dd>{steps}</dd></div>
        <div><dt>Links</dt><dd>{file.edges.length}</dd></div>
        <div><dt>Roles</dt><dd>{file.roles.length}</dd></div>
        <div><dt>Lanes</dt><dd>{file.lanes?.length ?? 0}</dd></div>
        <div><dt>Process id</dt><dd><code>{file.id}</code></dd></div>
        <div><dt>File</dt><dd>{props.path ? <code>{props.path}</code> : 'Not saved yet'}{props.storage ? ` · ${props.storage}` : ''}</dd></div>
      </dl>
      {props.onRenameFile && props.path && <button className="btn small" onClick={props.onRenameFile}><Icon name="edit" size={14} /> Rename the file</button>}
    </Dialog>
  )
}

// ---- help ----

export const SHORTCUTS: [string, string][] = [
  ['Ctrl S', 'Save (commit on GitHub)'],
  ['Ctrl Shift S', 'Save as…'],
  ['Ctrl Z', 'Undo'],
  ['Ctrl Shift Z', 'Redo'],
  ['Ctrl K  or  /', 'Find a step or run a command'],
  ['Ctrl P', 'Print the process, or save it as a PDF'],
  ['N', 'Add a step after the selected one'],
  ['Enter  or  F2', 'Rename the selected step'],
  ['Ctrl D', 'Duplicate the selected step or steps'],
  ['Ctrl C  Ctrl X  Ctrl V', 'Copy, cut and paste the selected steps, here or in another process'],
  ['Delete', 'Delete the selected step or link'],
  ['← →', 'Follow the links to the previous or next step'],
  ['↑ ↓', 'Go to the previous or next step in the process'],
  ['F', 'Fit the whole diagram in the window'],
  ['B', 'Show or hide the file list'],
  ['M', 'Show or hide the side panel'],
  ['Esc', 'Deselect, or close what is open'],
  ['?', 'This help'],
]

export function HelpDialog(props: { onClose(): void; onSample(): void }) {
  return (
    <Dialog title="Help" size="large" onClose={props.onClose} footer={<button className="btn primary" onClick={props.onClose}>Close</button>}>
      <div className="help">
        <section>
          <h3>RACI in one minute</h3>
          <p>For every step that needs doing, say who has which part:</p>
          <ul className="raci-key">
            <li><span className="badge R">R</span><b>Responsible</b> does the work. There can be several.</li>
            <li><span className="badge A">A</span><b>Accountable</b> owns the result and makes the final call. Exactly one per step.</li>
            <li><span className="badge C">C</span><b>Consulted</b> is asked before it is done (two-way).</li>
            <li><span className="badge I">I</span><b>Informed</b> is told afterwards (one-way).</li>
          </ul>
          <p>The same person can be both A and R. The Problems list points out steps with no Accountable, more than one, or nobody Responsible.</p>
        </section>
        <section>
          <h3>Working on the diagram</h3>
          <ul>
            <li><b>Select</b> a step to edit it in the side panel. Click a link to give it a label.</li>
            <li><b>Drag</b> a step to move it. Drop it in another lane to hand it to that lane.</li>
            <li><b>Link</b> steps by dragging from one of the dots that appear on a step’s edge to another step. Let go over empty space to create a new step there.</li>
            <li><b>Double-click</b> empty space to add a step. Use the <b>+</b> beside a selected step to add the next one.</li>
            <li>Press a role’s name in the RACI table to highlight where that role takes part.</li>
            <li><b>Tidy</b> in the toolbar lays everything out again. It can be undone.</li>
          </ul>
        </section>
        <section>
          <h3>Where your files live</h3>
          <ul>
            <li><b>This browser</b>: saved automatically, private to this browser on this device.</li>
            <li><b>A folder on this computer</b> (Chrome or Edge): real <code>.raci.json</code> files you can put under git or share. Saved automatically.</li>
            <li><b>A GitHub repository</b>: every save is a commit. You need a token; see the connect window.</li>
          </ul>
          <p>Use <b>Export</b> for a picture (SVG or PNG), a Visio drawing, a Mermaid diagram, a Markdown note, a RACI table for Excel, or a task board file for monday and similar tools. <b>Import</b> reads those tables and notes back, and Visio drawings (.vsdx).</p>
        </section>
        <section>
          <h3>Keyboard</h3>
          <table className="shortcuts">
            <tbody>
              {SHORTCUTS.map(([k, d]) => <tr key={k}><th scope="row">{k.split('  ').map((x, i) => (x === 'or' ? <span key={i}> or </span> : <kbd key={i}>{x}</kbd>))}</th><td>{d}</td></tr>)}
            </tbody>
          </table>
          <p className="hint">In the RACI table, select a cell and type R, A, C or I to switch a letter, and Backspace to clear it. On a Mac, use ⌘ in place of Ctrl.</p>
        </section>
        <p><button className="btn small" onClick={props.onSample}>Open the sample process</button></p>
      </div>
    </Dialog>
  )
}
