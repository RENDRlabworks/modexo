import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import type { Entry } from '../types'
import { newId } from '../db'
import { LANGUAGES } from '../highlight'
import {
  MAX_CLIP_SECONDS,
  blobUrl,
  domainOf,
  formatSeconds,
  normalizeUrl,
  readClip,
  readImage,
  type ClipInfo,
  type ImageInfo,
} from '../media'
import { Sheet } from './Sheet'
import { TagInput } from './TagInput'
import { FilmIcon, ImageIcon, PlusIcon, XIcon } from './Icons'

interface Props {
  entry?: Entry
  initialImage?: Blob
  initialUrl?: string
  allTags: string[]
  onSave: (entry: Entry) => Promise<void>
  onClose: () => void
}

export function EntryForm({ entry, initialImage, initialUrl, allTags, onSave, onClose }: Props) {
  const editing = !!entry
  const [image, setImage] = useState<ImageInfo | null>(
    entry ? { image: entry.image, imageW: entry.imageW, imageH: entry.imageH, thumb: entry.thumb } : null,
  )
  const [imageBusy, setImageBusy] = useState(false)
  const [imageError, setImageError] = useState('')
  const [url, setUrl] = useState(entry?.sourceUrl ?? initialUrl ?? '')
  const [urlTouched, setUrlTouched] = useState(false)
  const [name, setName] = useState(entry?.name ?? '')
  const [tags, setTags] = useState<string[]>(entry?.tags ?? [])
  const [code, setCode] = useState(entry?.code ?? '')
  const [codeLang, setCodeLang] = useState(entry?.codeLang ?? '')
  const [prompts, setPrompts] = useState<string[]>(entry?.prompts.length ? entry.prompts : [''])
  const [clip, setClip] = useState<ClipInfo | null>(
    entry?.clip
      ? { clip: entry.clip, clipW: entry.clipW, clipH: entry.clipH, clipDuration: entry.clipDuration }
      : null,
  )
  const [clipBusy, setClipBusy] = useState(false)
  const [clipError, setClipError] = useState('')
  const [more, setMore] = useState(editing)
  const [saving, setSaving] = useState(false)
  const [closing, setClosing] = useState(false)
  const imageInput = useRef<HTMLInputElement>(null)
  const clipInput = useRef<HTMLInputElement>(null)
  const urlInput = useRef<HTMLInputElement>(null)
  const clipErrorRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (clipError) clipErrorRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [clipError])

  const normalized = normalizeUrl(url)
  const urlError = urlTouched && url.trim() && !normalized ? 'Enter a full web address, like dribbble.com/shots/123' : ''
  const canSave = !!image && !!normalized && !imageBusy && !clipBusy && !saving

  const takeImage = async (file: Blob) => {
    setImageError('')
    setImageBusy(true)
    try {
      setImage(await readImage(file))
      if (!url.trim()) setTimeout(() => urlInput.current?.focus(), 0)
    } catch (err) {
      setImageError((err as Error).message)
    } finally {
      setImageBusy(false)
    }
  }

  const takeClip = async (file: Blob) => {
    setClipError('')
    setClipBusy(true)
    try {
      setClip(await readClip(file))
    } catch (err) {
      setClipError((err as Error).message)
    } finally {
      setClipBusy(false)
    }
  }

  useEffect(() => {
    if (initialImage) takeImage(initialImage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onPaste = (e: ClipboardEvent) => {
    const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'))
    if (file) {
      e.preventDefault()
      takeImage(file)
    }
  }

  const onDrop = (e: DragEvent) => {
    const files = Array.from(e.dataTransfer.files)
    const img = files.find((f) => f.type.startsWith('image/'))
    const vid = files.find((f) => f.type.startsWith('video/'))
    if (img || vid) e.preventDefault()
    if (img) takeImage(img)
    if (vid) {
      setMore(true)
      takeClip(vid)
    }
  }

  const save = async () => {
    setUrlTouched(true)
    if (!canSave || !image) return
    setSaving(true)
    const now = Date.now()
    const next: Entry = {
      id: entry?.id ?? newId(),
      createdAt: entry?.createdAt ?? now,
      updatedAt: now,
      name: name.trim(),
      sourceUrl: normalized,
      tags,
      code: code.replace(/\s+$/, ''),
      codeLang,
      prompts: prompts.map((p) => p.trim()).filter(Boolean),
      ...image,
      clip: clip?.clip ?? null,
      clipW: clip?.clipW ?? 0,
      clipH: clip?.clipH ?? 0,
      clipDuration: clip?.clipDuration ?? 0,
    }
    try {
      await onSave(next)
      setClosing(true)
    } catch (err) {
      setSaving(false)
      setImageError(`Could not save: ${(err as Error).message}`)
    }
  }

  const previewUrl = useMemo(() => (image ? blobUrl(image.thumb) : ''), [image])

  return (
    <Sheet
      title={editing ? 'Edit entry' : 'Add component'}
      onClose={onClose}
      closing={closing}
      footer={
        <>
          <span className="foot-hint">
            {!image ? 'Screenshot and source link required' : !normalized ? 'Add the source link to save' : ''}
          </span>
          <button
            type="button"
            className={editing ? 'btn btn-primary' : 'btn btn-accent'}
            disabled={!canSave}
            onClick={save}
          >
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
            Screenshot <span className="req">Required</span>
          </span>
          <input
            ref={imageInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) takeImage(f)
              e.target.value = ''
            }}
          />
          {image ? (
            <div className="shot-preview">
              <img src={previewUrl} alt="" />
              <div className="shot-meta">
                <span>
                  {image.imageW} × {image.imageH}
                </span>
                <button type="button" className="btn btn-sm" onClick={() => imageInput.current?.click()}>
                  Replace
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className={`dropzone${imageError ? ' has-error' : ''}`}
              onClick={() => imageInput.current?.click()}
              data-autofocus={!editing ? true : undefined}
              disabled={imageBusy}
            >
              <ImageIcon size={20} />
              <span className="dz-main">{imageBusy ? 'Reading image' : 'Choose a screenshot'}</span>
              <span className="dz-sub">or paste or drop it here</span>
            </button>
          )}
          {imageError && <p className="field-error">{imageError}</p>}
        </div>

        <div className="field">
          <label className="label" htmlFor="f-url">
            Source link <span className="req">Required</span>
          </label>
          <input
            ref={urlInput}
            id="f-url"
            className={`input${urlError ? ' has-error' : ''}`}
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="https://"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onBlur={() => setUrlTouched(true)}
            enterKeyHint="next"
          />
          {urlError && <p className="field-error">{urlError}</p>}
        </div>

        <div className="field">
          <label className="label" htmlFor="f-name">
            Name
          </label>
          <input
            id="f-name"
            className="input"
            placeholder={normalized ? domainOf(normalized) : 'Pricing toggle'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            enterKeyHint="next"
          />
        </div>

        <div className="field">
          <label className="label" htmlFor="f-tags">
            Tags
          </label>
          <TagInput id="f-tags" value={tags} onChange={setTags} suggestions={allTags} />
        </div>

        {!more ? (
          <button type="button" className="btn btn-block btn-dashed" onClick={() => setMore(true)}>
            <PlusIcon /> Code, prompts or clip
          </button>
        ) : (
          <>
            <div className="field">
              <div className="label-row">
                <label className="label" htmlFor="f-code">
                  Code
                </label>
                <select
                  className="select select-sm"
                  aria-label="Code language"
                  value={codeLang}
                  onChange={(e) => setCodeLang(e.target.value)}
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                id="f-code"
                className="input textarea mono"
                rows={6}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                placeholder="Paste the snippet"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>

            <div className="field">
              <span className="label">Prompts</span>
              <div className="prompt-list">
                {prompts.map((p, i) => (
                  <div key={i} className="prompt-edit">
                    <textarea
                      className="input textarea"
                      rows={2}
                      aria-label={`Prompt ${i + 1}`}
                      placeholder={i === 0 ? 'A prompt that recreates this component' : 'Another prompt'}
                      value={p}
                      onChange={(e) => setPrompts(prompts.map((x, j) => (j === i ? e.target.value : x)))}
                    />
                    {(prompts.length > 1 || p) && (
                      <button
                        type="button"
                        className="btn btn-icon btn-invisible"
                        aria-label={`Remove prompt ${i + 1}`}
                        onClick={() => setPrompts(prompts.length > 1 ? prompts.filter((_, j) => j !== i) : [''])}
                      >
                        <XIcon />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button type="button" className="btn btn-sm btn-invisible add-prompt" onClick={() => setPrompts([...prompts, ''])}>
                <PlusIcon /> Add prompt
              </button>
            </div>

            <div className="field">
              <span className="label">
                Clip <span className="hint">Up to {MAX_CLIP_SECONDS} seconds</span>
              </span>
              <input
                ref={clipInput}
                type="file"
                accept="video/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) takeClip(f)
                  e.target.value = ''
                }}
              />
              {clip ? (
                <div className="clip-row">
                  <FilmIcon />
                  <span className="clip-info">
                    {formatSeconds(clip.clipDuration)}
                    {clip.clipW ? ` · ${clip.clipW} × ${clip.clipH}` : ''}
                  </span>
                  <button type="button" className="btn btn-sm" onClick={() => clipInput.current?.click()}>
                    Replace
                  </button>
                  <button type="button" className="btn btn-sm btn-danger-text" onClick={() => setClip(null)}>
                    Remove
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`btn btn-block${clipError ? ' has-error' : ''}`}
                  onClick={() => clipInput.current?.click()}
                  disabled={clipBusy}
                >
                  <FilmIcon /> {clipBusy ? 'Checking clip length' : 'Choose a clip'}
                </button>
              )}
              {clipError && (
                <p className="field-error" role="alert" ref={clipErrorRef}>
                  {clipError}
                </p>
              )}
            </div>
          </>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
