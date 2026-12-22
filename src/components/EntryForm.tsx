import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import type { Category, CodeFile, Entry } from '../types'
import { upFront } from '../categories'
import { newId } from '../db'
import { guessCategory, guessName } from '../guess'
import { LANGUAGES, langForFile, languageLabel } from '../highlight'
import { draftFromFiles, draftFromPaste, type Draft } from '../intake'
import {
  MAX_CLIP_SECONDS,
  blobUrl,
  domainOf,
  formatSeconds,
  normalizeUrl,
  posterFrom,
  readClip,
  readImage,
  type ClipInfo,
  type ImageInfo,
} from '../media'
import { makeTile } from '../tile'
import { CategoryPicker } from './Picker'
import { Sheet } from './Sheet'
import { TagInput } from './TagInput'
import { ImageIcon, PlusIcon, XIcon } from './Icons'

interface Props {
  /** The component being edited. Missing when adding one. */
  entry?: Entry
  /** What a new one starts with: something pasted or dropped, or the category it was added from. */
  draft?: Draft
  categories: Category[]
  allTags: string[]
  onSave: (entry: Entry) => Promise<void>
  onClose: () => void
}

const blankFile = (): CodeFile => ({ name: '', lang: '', content: '' })

function FilesEditor({ files, onChange, focus }: { files: CodeFile[]; onChange: (f: CodeFile[]) => void; focus: boolean }) {
  const update = (i: number, patch: Partial<CodeFile>) => onChange(files.map((f, j) => (j === i ? { ...f, ...patch } : f)))
  return (
    <div className="field">
      <span className="label">Code</span>
      <div className="file-list">
        {files.map((f, i) => (
          <div key={i} className="file-edit">
            <div className="file-edit-head">
              <input
                className="input input-sm mono"
                aria-label={`File ${i + 1} name`}
                placeholder={i === 0 ? 'component.tsx' : 'utils.ts'}
                value={f.name}
                onChange={(e) => update(i, { name: e.target.value })}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
              <select
                className="select select-sm"
                aria-label={`File ${i + 1} language`}
                value={f.lang}
                onChange={(e) => update(i, { lang: e.target.value })}
              >
                {LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.id === '' && langForFile(f) ? `Auto (${languageLabel(langForFile(f))})` : l.label}
                  </option>
                ))}
              </select>
              {(files.length > 1 || f.content || f.name) && (
                <button
                  type="button"
                  className="btn btn-icon btn-invisible"
                  aria-label={`Remove file ${i + 1}`}
                  onClick={() => onChange(files.length > 1 ? files.filter((_, j) => j !== i) : [blankFile()])}
                >
                  <XIcon />
                </button>
              )}
            </div>
            <textarea
              className="input textarea mono"
              rows={6}
              autoFocus={focus && i === 0}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-label={`File ${i + 1} code`}
              placeholder="Paste the code"
              value={f.content}
              onChange={(e) => update(i, { content: e.target.value })}
            />
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-sm btn-invisible add-file" onClick={() => onChange([...files, blankFile()])}>
        <PlusIcon /> Add file
      </button>
    </div>
  )
}

function CategoryField({ categories, value, onChange }: { categories: Category[]; value: string; onChange: (c: string) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const mine = useMemo(() => [...categories].sort((a, b) => b.count - a.count).map((c) => c.name), [categories])
  const chips = upFront(mine, value)
  return (
    <div className="field">
      <span className="label" id="f-category">
        Category
      </span>
      <div className="cat-chips" role="group" aria-labelledby="f-category">
        {chips.map((c) => (
          <button
            key={c}
            type="button"
            className={`chip${c === value ? ' is-active' : ''}`}
            aria-pressed={c === value}
            onClick={() => onChange(c === value ? '' : c)}
          >
            {c}
          </button>
        ))}
        <button
          type="button"
          className="chip chip-more"
          aria-haspopup="dialog"
          aria-label="More categories, or a new one"
          onClick={(e) => setAnchor(e.currentTarget)}
        >
          <PlusIcon size={12} /> More
        </button>
      </div>
      {anchor && (
        <CategoryPicker
          anchor={anchor}
          categories={categories}
          value={value}
          onPick={onChange}
          onClose={() => setAnchor(null)}
        />
      )}
    </div>
  )
}

const imageOf = (e: Entry): ImageInfo => ({ image: e.image, imageW: e.imageW, imageH: e.imageH, thumb: e.thumb })
const clipOf = (e: Entry): ClipInfo | null =>
  e.clip && { clip: e.clip, clipW: e.clipW, clipH: e.clipH, clipDuration: e.clipDuration }

const isField = (el: EventTarget) => /^(INPUT|TEXTAREA|SELECT)$/.test((el as Element).tagName)

export function EntryForm({ entry, draft, categories, allTags, onSave, onClose }: Props) {
  const editing = !!entry
  const [image, setImage] = useState<ImageInfo | null>(() => (entry ? imageOf(entry) : null))
  const [clip, setClip] = useState<ClipInfo | null>(() => (entry ? clipOf(entry) : null))
  const [busy, setBusy] = useState(false)
  const [mediaError, setMediaError] = useState('')
  const [url, setUrl] = useState(entry?.sourceUrl ?? draft?.url ?? '')
  const [urlTouched, setUrlTouched] = useState(false)
  // Null until typed or picked. Until then they follow what the link and code suggest.
  const [ownName, setName] = useState<string | null>(entry?.name ?? null)
  const [ownCategory, setCategory] = useState<string | null>(entry?.category ?? draft?.category ?? null)
  const [notes, setNotes] = useState(entry?.notes ?? '')
  const [tags, setTags] = useState<string[]>(entry?.tags ?? [])
  const [files, setFiles] = useState<CodeFile[]>(() => (entry ?? draft)?.files ?? [])
  /** The parts that wait behind a button until they are wanted. 'new' ones take the focus as they open. */
  const [open, setOpen] = useState<Record<'code' | 'notes' | 'tags', boolean | 'new'>>({
    code: files.length > 0,
    notes: !!notes,
    tags: tags.length > 0,
  })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [closing, setClosing] = useState(false)
  const picture = useRef<HTMLInputElement>(null)
  const link = useRef<HTMLInputElement>(null)

  const sourceUrl = normalizeUrl(url)
  const badUrl = !!url.trim() && !sourceUrl
  const hasCode = files.some((f) => f.content.trim())
  const known = useMemo(() => categories.map((c) => c.name), [categories])
  const name = ownName ?? guessName({ sourceUrl, files })
  const category = ownCategory ?? guessCategory({ name, sourceUrl, files, tags }, known)
  const enough = !!image || !!sourceUrl || hasCode
  const canSave = enough && !badUrl && !busy && !saving

  // Closing asks first when something was changed here. What the form opened with doesn't count.
  const now = JSON.stringify([url, ownName, ownCategory, notes, tags, files])
  const [start] = useState(now)
  const [mediaChanged, setMediaChanged] = useState(false)
  const dirty = !saving && (now !== start || mediaChanged)

  /** Reads a picture or clip into the slot. A clip brings a still from it along, for the grid. */
  const take = async (media: { image?: Blob; clip?: Blob }) => {
    setMediaError('')
    setBusy(true)
    try {
      const nextClip = media.clip ? await readClip(media.clip) : null
      const nextImage = await readImage(media.image ?? (await posterFrom(media.clip!)))
      setClip(nextClip)
      setImage(nextImage)
      return true
    } catch (err) {
      setMediaError((err as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const change = async (media: { image?: Blob; clip?: Blob }) => {
    if (!(await take(media))) return
    setMediaChanged(true)
    if (!url.trim()) link.current?.focus()
  }

  useEffect(() => {
    if (draft?.image || draft?.clip) void take(draft).then((ok) => ok && !draft.url && link.current?.focus())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Something pasted or dropped on the form goes to the part it belongs in. */
  const accept = (d: Draft) => {
    if (d.image || d.clip) void change(d)
    if (d.url) setUrl(d.url)
    if (d.files) {
      setFiles((cur) => [...cur.filter((f) => f.content.trim()), ...d.files!])
      setOpen((o) => ({ ...o, code: true }))
    }
  }

  const onPaste = (e: ClipboardEvent) => {
    // Text pasted into a field is for that field. A picture never is.
    if (isField(e.target) && !e.clipboardData.files.length) return
    const d = draftFromPaste(e.clipboardData)
    if (!d) return
    e.preventDefault()
    accept(d)
  }

  const onDrop = async (e: DragEvent) => {
    if (!e.dataTransfer.files.length) return
    e.preventDefault()
    const d = await draftFromFiles(Array.from(e.dataTransfer.files))
    if (d) accept(d)
  }

  const save = async () => {
    setUrlTouched(true)
    if (!canSave) return
    setSaving(true)
    setSaveError('')
    try {
      const kept = files
        .map((f) => ({ name: f.name.trim(), lang: f.lang, content: f.content.replace(/\s+$/, '') }))
        .filter((f) => f.content)
      const shown = image ?? (await readImage(await makeTile({ name: name.trim(), sourceUrl, files: kept })))
      const at = Date.now()
      await onSave({
        id: entry?.id ?? newId(),
        createdAt: entry?.createdAt ?? at,
        updatedAt: at,
        name: name.trim(),
        category,
        sourceUrl,
        tags,
        notes: notes.trim(),
        files: kept,
        tech: entry?.tech ?? [],
        license: entry?.license ?? 'unknown',
        ...shown,
        clip: clip?.clip ?? null,
        clipW: clip?.clipW ?? 0,
        clipH: clip?.clipH ?? 0,
        clipDuration: clip?.clipDuration ?? 0,
      })
      setClosing(true)
    } catch (err) {
      setSaving(false)
      setSaveError(`Could not save. ${(err as Error).message}`)
    }
  }

  const reveal = (part: 'code' | 'notes' | 'tags', label: string) =>
    !open[part] && (
      <button
        type="button"
        className="chip chip-add"
        onClick={() => {
          if (part === 'code' && !files.length) setFiles([blankFile()])
          setOpen((o) => ({ ...o, [part]: 'new' }))
        }}
      >
        <PlusIcon size={12} /> {label}
      </button>
    )

  return (
    <Sheet
      title={editing ? 'Edit component' : 'Add component'}
      onClose={onClose}
      closing={closing}
      dirty={dirty}
      footer={
        <>
          <span className={`foot-hint${saveError ? ' is-error' : ''}`} role={saveError ? 'alert' : undefined}>
            {saveError || (enough || busy ? '' : 'Add a picture, a link or some code')}
          </span>
          <button type="button" className={editing ? 'btn btn-primary' : 'btn btn-accent'} disabled={!canSave} onClick={save}>
            {saving ? 'Saving' : editing ? 'Save changes' : 'Add to library'}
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
        onPaste={onPaste}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            save()
          }
        }}
      >
        <div className="field">
          <span className="label">
            Picture <span className="hint">or a clip up to {MAX_CLIP_SECONDS} seconds</span>
          </span>
          <input
            ref={picture}
            type="file"
            accept="image/*,video/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void change(f.type.startsWith('video/') ? { clip: f } : { image: f })
              e.target.value = ''
            }}
          />
          {image ? (
            <div className="shot-preview">
              {clip ? (
                <video src={blobUrl(clip.clip)} poster={blobUrl(image.thumb)} muted loop autoPlay playsInline aria-label="The clip" />
              ) : (
                <img src={blobUrl(image.thumb)} alt="" />
              )}
              <div className="shot-meta">
                <span>
                  {clip ? `${formatSeconds(clip.clipDuration)} clip` : `${image.imageW} × ${image.imageH}`}
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-invisible"
                  onClick={() => {
                    setImage(null)
                    setClip(null)
                    setMediaChanged(true)
                  }}
                >
                  Remove
                </button>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => picture.current?.click()}>
                  {busy ? 'Reading' : 'Replace'}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className={`dropzone${mediaError ? ' has-error' : ''}`}
              onClick={() => picture.current?.click()}
              data-autofocus={!editing ? true : undefined}
              disabled={busy}
            >
              <ImageIcon size={20} />
              <span className="dz-main">{busy ? 'Reading the file' : 'Choose a picture or clip'}</span>
              <span className="dz-sub hint-desktop">or paste or drop it here</span>
            </button>
          )}
          {mediaError && (
            <p className="field-error" role="alert">
              {mediaError}
            </p>
          )}
        </div>

        <div className="field">
          <label className="label" htmlFor="f-url">
            Link
          </label>
          <input
            ref={link}
            id="f-url"
            className={`input${urlTouched && badUrl ? ' has-error' : ''}`}
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Where you found it"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onBlur={() => setUrlTouched(true)}
            aria-invalid={urlTouched && badUrl}
            aria-describedby={urlTouched && badUrl ? 'f-url-error' : undefined}
            enterKeyHint="next"
          />
          {urlTouched && badUrl && (
            <p className="field-error" id="f-url-error">
              Enter a full web address, like dribbble.com/shots/123
            </p>
          )}
        </div>

        <div className="field">
          <label className="label" htmlFor="f-name">
            Name
          </label>
          <input
            id="f-name"
            className="input"
            placeholder={sourceUrl ? domainOf(sourceUrl) : 'Pricing toggle'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            enterKeyHint="next"
          />
        </div>

        <CategoryField categories={categories} value={category} onChange={setCategory} />

        {open.code && <FilesEditor files={files.length ? files : [blankFile()]} onChange={setFiles} focus={open.code === 'new'} />}

        {open.notes && (
          <div className="field">
            <label className="label" htmlFor="f-notes">
              Notes
            </label>
            <textarea
              id="f-notes"
              className="input textarea"
              rows={4}
              autoFocus={open.notes === 'new'}
              placeholder="How it moves, where you might use it, a prompt that recreates it"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        )}

        {open.tags && (
          <div className="field">
            <label className="label" htmlFor="f-tags">
              Tags
            </label>
            <TagInput id="f-tags" value={tags} onChange={setTags} suggestions={allTags} autoFocus={open.tags === 'new'} />
          </div>
        )}

        {!(open.code && open.notes && open.tags) && (
          <div className="cat-chips">
            {reveal('code', 'Code')}
            {reveal('notes', 'Notes')}
            {reveal('tags', 'Tags')}
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
