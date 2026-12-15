// The Problems list and the raw JSON view.
import { useEffect, useState } from 'react'
import { parseProcess, serialize, type ProcessFile } from '../model'
import { RULES, type Issue } from '../validate'
import { Icon } from './icons'
import { copyText, download, useKit } from './kit'

export function Problems(props: { issues: Issue[]; file: ProcessFile; onPick(issue: Issue): void; onChecks(): void }) {
  const { issues, file } = props
  const group = (prefix: string) => issues.filter((i) => i.rule.startsWith(prefix))
  const where = (i: Issue) =>
    i.step ? file.nodes.find((n) => n.id === i.step)?.label || i.step
    : i.link ? 'A link'
    : i.role ? file.roles.find((r) => r.id === i.role)?.name ?? i.role
    : ''
  const section = (title: string, list: Issue[]) =>
    list.length > 0 && (
      <section>
        <h3>{title} <span className="count">{list.length}</span></h3>
        <ul className="problem-list">
          {list.map((i, k) => (
            <li key={`${i.rule}-${i.step ?? i.link ?? i.role ?? ''}-${k}`}>
              <button onClick={() => props.onPick(i)}>
                <Icon name="alert" size={15} />
                <span>
                  <b>{where(i)}</b>
                  <span className="msg">{i.message}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
  return (
    <div className="problems">
      {issues.length === 0 && (
        <div className="all-good">
          <Icon name="check" size={22} />
          <p><b>No problems found.</b></p>
          <p className="hint">{RULES.filter((r) => r.on).length} checks are on. Every task has someone responsible and accountable, and every step can be reached.</p>
        </div>
      )}
      {section('RACI', group('raci.'))}
      {section('Diagram', group('map.'))}
      {section('Documents and links', [...group('rec.'), ...group('ref.')])}
      <p className="hint"><button className="link" onClick={props.onChecks}>Choose which checks run</button></p>
    </div>
  )
}

export function JsonPanel(props: { file: ProcessFile; path?: string; onApply(next: ProcessFile): void }) {
  const text = serialize(props.file)
  const kit = useKit()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(text)
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (!editing) setDraft(text)
  }, [text, editing])
  const apply = () => {
    try {
      props.onApply(parseProcess(draft))
      setEditing(false)
      setError(undefined)
      kit.toast('Applied. You can undo this.', 'success')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <div className="json">
      <div className="json-tools">
        <button className="btn small" onClick={async () => kit.toast((await copyText(editing ? draft : text)) ? 'Copied' : 'Copy was blocked. Select the text instead.', 'info')}><Icon name="copy" size={14} /> Copy</button>
        <button className="btn small" onClick={() => download((props.path?.split('/').pop() ?? `${props.file.id}.raci.json`), text, 'application/json')}><Icon name="download" size={14} /> Download</button>
        {editing
          ? (
            <>
              <button className="btn small primary" onClick={apply}>Apply</button>
              <button className="btn small" onClick={() => (setEditing(false), setError(undefined))}>Cancel</button>
            </>
          )
          : <button className="btn small" onClick={() => setEditing(true)}><Icon name="edit" size={14} /> Edit as text</button>}
      </div>
      {error && <p className="problem" role="alert">{error}</p>}
      {editing
        ? <textarea className="json-edit" aria-label="Process JSON" spellCheck={false} value={draft} onChange={(e) => setDraft(e.target.value)} />
        : <pre tabIndex={0} aria-label="Process JSON">{text}</pre>}
    </div>
  )
}
