import { useEffect, useState } from 'react'
import type { Project } from '../types'
import { normalizeUrl } from '../media'
import { Sheet } from './Sheet'
import { TrashIcon } from './Icons'

interface Props {
  project?: Project
  onSave: (fields: Pick<Project, 'name' | 'link' | 'notes'>) => Promise<void>
  onDelete?: () => Promise<void>
  onClose: () => void
}

export function ProjectForm({ project, onSave, onDelete, onClose }: Props) {
  const editing = !!project
  const [name, setName] = useState(project?.name ?? '')
  const [link, setLink] = useState(project?.link ?? '')
  const [notes, setNotes] = useState(project?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [closing, setClosing] = useState(false)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!confirmDelete) return
    const t = setTimeout(() => setConfirmDelete(false), 3000)
    return () => clearTimeout(t)
  }, [confirmDelete])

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
      setError(`Could not save: ${(err as Error).message}`)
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
          {editing && onDelete ? (
            <button
              type="button"
              className={`btn btn-sm btn-danger${confirmDelete ? ' is-armed' : ''}`}
              onClick={async () => {
                if (!confirmDelete) return setConfirmDelete(true)
                await onDelete()
                setClosing(true)
              }}
            >
              <TrashIcon />
              <span>{confirmDelete ? 'Tap again to delete' : 'Delete project'}</span>
            </button>
          ) : (
            <span className="foot-hint">{name.trim() ? '' : 'Name required'}</span>
          )}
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
            Name <span className="req">Required</span>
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
            placeholder="https://"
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
        <p className="form-note">Deleting a project never deletes its components. They stay in your library.</p>
        {error && <p className="field-error">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
