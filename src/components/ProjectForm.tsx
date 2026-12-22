import { useState } from 'react'
import type { Project } from '../types'
import { normalizeUrl } from '../media'
import { Sheet } from './Sheet'

interface Props {
  project?: Project
  onSave: (fields: Pick<Project, 'name' | 'link' | 'notes'>) => Promise<void>
  onClose: () => void
}

export function ProjectForm({ project, onSave, onClose }: Props) {
  const editing = !!project
  const [name, setName] = useState(project?.name ?? '')
  const [link, setLink] = useState(project?.link ?? '')
  const [notes, setNotes] = useState(project?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [closing, setClosing] = useState(false)
  const [error, setError] = useState('')

  const linkValue = link.trim() ? normalizeUrl(link) : ''
  const linkError = link.trim() && !linkValue ? 'Enter a full web address, like acme.com' : ''
  const canSave = !!name.trim() && !linkError && !saving
  const dirty =
    !saving &&
    (name !== (project?.name ?? '') || link !== (project?.link ?? '') || notes !== (project?.notes ?? ''))

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    try {
      await onSave({ name: name.trim(), link: linkValue, notes: notes.trim() })
      setClosing(true)
    } catch (err) {
      setSaving(false)
      setError(`Could not save. ${(err as Error).message}`)
    }
  }

  return (
    <Sheet
      title={editing ? 'Edit project' : 'New project'}
      onClose={onClose}
      closing={closing}
      dirty={dirty}
      footer={
        <>
          <span className={`foot-hint${error ? ' is-error' : ''}`} role={error ? 'alert' : undefined}>
            {error}
          </span>
          <button type="button" className="btn btn-primary" disabled={!canSave} onClick={save}>
            {saving ? 'Saving' : editing ? 'Save changes' : 'Create project'}
          </button>
        </>
      }
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            save()
          }
        }}
      >
        <div className="field">
          <label className="label" htmlFor="p-name">
            Name
          </label>
          <input
            id="p-name"
            className="input"
            placeholder="Acme marketing site"
            value={name}
            onChange={(e) => setName(e.target.value)}
            data-autofocus
            enterKeyHint="next"
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="p-link">
            Link
          </label>
          <input
            id="p-link"
            className={`input${linkError ? ' has-error' : ''}`}
            type="url"
            inputMode="url"
            placeholder="acme.com"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {linkError && <p className="field-error">{linkError}</p>}
        </div>
        <div className="field">
          <label className="label" htmlFor="p-notes">
            Notes
          </label>
          <textarea
            id="p-notes"
            className="input textarea"
            rows={3}
            placeholder="Brief, client, stack, anything worth remembering"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
