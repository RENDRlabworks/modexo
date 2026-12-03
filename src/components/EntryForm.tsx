import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import type { CodeFile, Entry } from '../types'
import { newId } from '../db'
import { findDuplicate, mergeInto, pageKey, type Draft, type MergeParts } from '../draft'
import { LANGUAGES, langForFile, languageLabel } from '../highlight'
import { COMPONENT_TYPES, LICENSES, TECH_SUGGESTIONS, type ComponentType, type License } from '../taxonomy'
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
import { ruleFill } from '../autofill'
import { aiFill, aiReady, loadAi } from '../ai'
import { Sheet } from './Sheet'
import { TagInput } from './TagInput'
import { AiSetupInline, useAiSettings } from './AiSettings'
import { FilmIcon, ImageIcon, PlusIcon, SparkleIcon, XIcon } from './Icons'

interface Props {
  entry?: Entry
  /** Starting values for a new entry: a pasted screenshot, a link, or a capture from the extension. */
  draft?: Draft
  /** Editing only: captured parts being added to this entry. */
  merge?: MergeParts
  /** The library, to warn before saving the same page or code twice. */
  entries: Entry[]
  /** Opens the existing entry with this form's code, clip and reference added to it. */
  onAddToExisting?: (id: string, parts: MergeParts) => void
  allTags: string[]
  allTech: string[]
  onSave: (entry: Entry) => Promise<void>
  onClose: () => void
}

const blankFile = (): CodeFile => ({ name: '', lang: '', content: '' })

/** Fields the rules can fill. One stays filled by the rules until someone edits it. */
type AutoField = 'name' | 'type' | 'tech' | 'deps' | 'license'
const isEmpty = (v: string | string[]) => (Array.isArray(v) ? v.length === 0 : !v || v === 'unknown')
const pageKeyMatch = (a: string, b: string) => !!pageKey(a) && pageKey(a) === pageKey(b)

function FilesEditor({ files, onChange }: { files: CodeFile[]; onChange: (f: CodeFile[]) => void }) {
  const update = (i: number, patch: Partial<CodeFile>) => onChange(files.map((f, j) => (j === i ? { ...f, ...patch } : f)))
  return (
    <div className="field">
      <span className="label">
        Code {files.length > 1 && <span className="hint">{files.length} files</span>}
      </span>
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
      <button type="button" className="btn btn-sm btn-invisible add-prompt" onClick={() => onChange([...files, blankFile()])}>
        <PlusIcon /> Add file
      </button>
    </div>
  )
}

export function EntryForm({ entry, draft, merge, entries, onAddToExisting, allTags, allTech, onSave, onClose }: Props) {
  const editing = !!entry
  // Fields that start from the entry, with any captured parts added on top.
  const [start] = useState(() => {
    const base = entry
      ? (() => {
          const m = merge ? mergeInto(entry, merge) : entry
          return { url: entry.sourceUrl, name: entry.name, files: m.files, deps: m.dependencies, install: m.installCommand, ref: m.reference }
        })()
      : {
          url: draft?.url ?? '',
          name: draft?.name ?? '',
          files: draft?.files ?? [],
          deps: draft?.dependencies ?? [],
          install: draft?.installCommand ?? '',
          ref: draft?.reference ?? null,
        }
    // Rules fill what is still empty. Those fields stay theirs until someone edits them.
    const r = ruleFill({
      name: base.name,
      sourceUrl: base.url,
      tags: entry?.tags ?? [],
      files: base.files,
      dependencies: base.deps,
      installCommand: base.install,
      reference: base.ref,
    })
    const auto: Partial<Record<AutoField, string>> = {}
    const pick = <T extends string | string[]>(field: AutoField, have: T, rule: T): T => {
      if (!isEmpty(have)) return have
      auto[field] = JSON.stringify(rule)
      return rule
    }
    return {
      ...base,
      name: pick('name', base.name, r.name),
      type: pick<ComponentType | ''>('type', entry?.type ?? '', r.type),
      tech: pick('tech', entry?.tech ?? [], r.tech),
      deps: pick('deps', base.deps, r.dependencies),
      license: pick<License>('license', entry?.license ?? 'unknown', r.license || 'unknown'),
      auto,
    }
  })
  const auto = useRef(start.auto)
  const draftClip = entry ? (merge && !entry.clip ? merge.clip : undefined) : draft?.clip
  const initialImage = draft?.image
  const [image, setImage] = useState<ImageInfo | null>(
    entry ? { image: entry.image, imageW: entry.imageW, imageH: entry.imageH, thumb: entry.thumb } : null,
  )
  const [imageBusy, setImageBusy] = useState(false)
  const [imageError, setImageError] = useState('')
  const [url, setUrl] = useState(start.url)
  const [urlTouched, setUrlTouched] = useState(false)
  const [name, setName] = useState(start.name)
  const [tags, setTags] = useState<string[]>(entry?.tags ?? [])
  const [files, setFiles] = useState<CodeFile[]>(start.files.length ? start.files : [blankFile()])
  const [type, setType] = useState<ComponentType | ''>(start.type)
  const [tech, setTech] = useState<string[]>(start.tech)
  const [license, setLicense] = useState<License>(start.license)
  const [dependencies, setDependencies] = useState<string[]>(start.deps)
  const [installCommand, setInstallCommand] = useState(start.install)
  const [refHtml, setRefHtml] = useState(start.ref?.html ?? '')
  const [refCss, setRefCss] = useState(start.ref?.css ?? '')
  const techSuggestions = useMemo(() => Array.from(new Set([...allTech, ...TECH_SUGGESTIONS])), [allTech])
  const [prompts, setPrompts] = useState<string[]>(entry?.prompts.length ? entry.prompts : [''])
  const [clip, setClip] = useState<ClipInfo | null>(
    entry?.clip
      ? { clip: entry.clip, clipW: entry.clipW, clipH: entry.clipH, clipDuration: entry.clipDuration }
      : null,
  )
  const [clipBusy, setClipBusy] = useState(false)
  const [clipError, setClipError] = useState('')
  const [more, setMore] = useState(
    editing || start.files.length > 0 || start.deps.length > 0 || !!start.install || !!start.ref || !!draftClip,
  )
  const [dupDismissed, setDupDismissed] = useState(false)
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

  // Unsaved changes, so closing asks first. A screenshot that arrived with the form (a paste or drop) is the
  // starting point, not a change.
  const fields = JSON.stringify([url, name, tags, files, type, tech, license, dependencies, installCommand, refHtml, refCss, prompts])
  const baseFields = useRef(fields)
  const baseImage = useRef<Blob | null | undefined>(
    entry ? entry.image : initialImage || draft?.clip ? undefined : null,
  )
  if (baseImage.current === undefined && image) baseImage.current = image.image
  // A clip that arrived with the form is its starting point too, once it has been read.
  const baseClip = useRef<Blob | null | undefined>(entry ? entry.clip : draftClip ? undefined : null)
  if (baseClip.current === undefined && clip) baseClip.current = clip.clip
  const dirty =
    !!merge ||
    fields !== baseFields.current ||
    (baseImage.current !== undefined && (image?.image ?? null) !== baseImage.current) ||
    (baseClip.current !== undefined && (clip?.clip ?? null) !== baseClip.current)

  const duplicate = useMemo(
    () => (editing || dupDismissed ? null : findDuplicate(entries, url, files)),
    [editing, dupDismissed, entries, url, files],
  )

  // ---------------------------------------------------------------- auto-fill

  const isAuto = (field: AutoField, v: string | string[]) =>
    auto.current[field] !== undefined && auto.current[field] === JSON.stringify(v)
  const autoHint = (field: AutoField, v: string | string[]) =>
    isAuto(field, v) && !isEmpty(v) ? <span className="hint hint-auto">Auto</span> : null

  // As code, links and names come in, the rules refill the fields nobody has edited yet.
  useEffect(() => {
    const r = ruleFill({ name, sourceUrl: url, tags, files, dependencies, installCommand, reference: null })
    const apply = <T extends string | string[]>(field: AutoField, cur: T, next: T, set: (v: T) => void) => {
      if (!isAuto(field, cur)) return
      const j = JSON.stringify(next)
      if (j === auto.current[field]) return
      auto.current[field] = j
      set(next)
    }
    apply('name', name, r.name, setName)
    apply<ComponentType | ''>('type', type, r.type, setType)
    apply('tech', tech, r.tech, setTech)
    apply('deps', dependencies, r.dependencies, setDependencies)
    apply<License>('license', license, r.license || 'unknown', setLicense)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, url, tags, files, dependencies, installCommand])

  const ai = useAiSettings()
  const [aiBusy, setAiBusy] = useState(false)
  const [aiNote, setAiNote] = useState('')
  const [aiError, setAiError] = useState('')
  const [aiSetup, setAiSetup] = useState(false)
  const aiAbort = useRef<AbortController | null>(null)
  useEffect(() => () => aiAbort.current?.abort(), [])

  const runAi = async () => {
    if (!image) return
    aiAbort.current?.abort()
    const ctl = new AbortController()
    aiAbort.current = ctl
    setAiBusy(true)
    setAiError('')
    setAiNote('')
    try {
      const res = await aiFill(
        loadAi(),
        {
          image: image.image,
          name,
          sourceUrl: normalized || url,
          tags,
          tech,
          files: files.filter((f) => f.content.trim()),
          dependencies,
          reference: refHtml.trim() || refCss.trim() ? { html: refHtml, css: refCss } : null,
        },
        ctl.signal,
      )
      if (ctl.signal.aborted) return
      const filled: string[] = []
      if (res.name && (!name.trim() || isAuto('name', name))) {
        filled.push('name')
        delete auto.current.name
        setName(res.name)
      }
      if (res.type && (!type || isAuto('type', type))) {
        filled.push('type')
        delete auto.current.type
        setType(res.type)
      }
      const newTech = res.tech.filter((t) => !tech.includes(t))
      if (newTech.length) {
        filled.push('tech')
        delete auto.current.tech
        setTech((cur) => [...cur, ...newTech.filter((t) => !cur.includes(t))])
      }
      if (res.prompt && !prompts.some((p) => p.trim() === res.prompt)) {
        filled.push('a prompt')
        setMore(true)
        setPrompts((cur) => {
          const kept = cur.filter((p) => p.trim())
          return [...kept, res.prompt]
        })
      }
      setAiNote(
        filled.length
          ? `Filled ${filled.length > 1 ? `${filled.slice(0, -1).join(', ')} and ${filled[filled.length - 1]}` : filled[0]}`
          : 'Nothing new to add',
      )
    } catch (err) {
      if (!ctl.signal.aborted) setAiError((err as Error).message)
    } finally {
      if (aiAbort.current === ctl) {
        aiAbort.current = null
        setAiBusy(false)
      }
    }
  }

  const stopAi = () => {
    aiAbort.current?.abort()
    aiAbort.current = null
    setAiBusy(false)
  }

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
    if (draftClip) {
      takeClip(draftClip)
      // A clip without a screenshot gets its first frame as the screenshot.
      if (!initialImage && !entry) {
        setImageBusy(true)
        posterFrom(draftClip)
          .then(takeImage)
          .catch(() => setImageBusy(false))
      }
    }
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
      files: files
        .map((f) => ({ name: f.name.trim(), lang: f.lang, content: f.content.replace(/\s+$/, '') }))
        .filter((f) => f.content),
      dependencies,
      installCommand: installCommand.trim(),
      license,
      type,
      tech,
      reference: refHtml.trim() || refCss.trim() ? { html: refHtml.replace(/\s+$/, ''), css: refCss.replace(/\s+$/, '') } : null,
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
      title={merge ? 'Add to existing' : editing ? 'Edit entry' : 'Add component'}
      onClose={onClose}
      closing={closing}
      dirty={dirty && !saving}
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
        {duplicate && (
          <div className="dup-warn" role="status">
            <div className="dup-text">
              <strong>Already in your library</strong>
              <span>
                {duplicate.name || domainOf(duplicate.sourceUrl)} has the same{' '}
                {pageKeyMatch(duplicate.sourceUrl, url) ? 'page' : 'code'}.
              </span>
            </div>
            <div className="dup-actions">
              {onAddToExisting && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    onAddToExisting(duplicate.id, {
                      files: files.filter((f) => f.content.trim()),
                      dependencies,
                      installCommand: installCommand.trim(),
                      reference: refHtml.trim() || refCss.trim() ? { html: refHtml, css: refCss } : null,
                      clip: clip?.clip,
                    })
                  }
                >
                  Add to existing
                </button>
              )}
              <button type="button" className="btn btn-sm btn-invisible" onClick={() => setDupDismissed(true)}>
                Save anyway
              </button>
            </div>
          </div>
        )}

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

        {image && (
          <div className="field">
            <div className="ai-fill">
              <button
                type="button"
                className="btn btn-sm"
                disabled={aiBusy || imageBusy}
                onClick={() => (aiReady(ai) ? runAi() : setAiSetup(true))}
              >
                <SparkleIcon /> {aiBusy ? 'Filling' : 'Fill with AI'}
              </button>
              {aiBusy ? (
                <button type="button" className="btn btn-sm btn-invisible" onClick={stopAi}>
                  Stop
                </button>
              ) : (
                <span className="ai-fill-note" role="status">
                  {aiNote || (aiReady(ai) ? 'Name, type, tech and a recreate prompt' : 'Uses your own API key')}
                </span>
              )}
            </div>
            {aiError && (
              <p className="field-error" role="alert">
                {aiError}
              </p>
            )}
            {aiSetup && !aiBusy && (
              <AiSetupInline
                onSaved={() => {
                  setAiSetup(false)
                  runAi()
                }}
                onCancel={() => setAiSetup(false)}
              />
            )}
          </div>
        )}

        <div className="field">
          <label className="label" htmlFor="f-name">
            Name {autoHint('name', name)}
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

        <div className="field-row">
          <div className="field">
            <label className="label" htmlFor="f-type">
              Type {autoHint('type', type)}
            </label>
            <select
              id="f-type"
              className="select"
              value={type}
              onChange={(e) => setType(e.target.value as ComponentType | '')}
            >
              <option value="">Not set</option>
              {COMPONENT_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="f-license">
              License {autoHint('license', license)}
            </label>
            <select
              id="f-license"
              className="select"
              value={license}
              onChange={(e) => setLicense(e.target.value as License)}
            >
              {LICENSES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label className="label" htmlFor="f-tech">
            Tech {autoHint('tech', tech)}
          </label>
          <TagInput
            id="f-tech"
            value={tech}
            onChange={setTech}
            suggestions={techSuggestions}
            placeholder="tailwind, motion, gsap"
            showAllWhenEmpty
          />
        </div>

        {!more ? (
          <button type="button" className="btn btn-block btn-dashed" onClick={() => setMore(true)}>
            <PlusIcon /> Code, prompts, clip or reference
          </button>
        ) : (
          <>
            <FilesEditor files={files} onChange={setFiles} />

            <div className="field">
              <label className="label" htmlFor="f-deps">
                Dependencies {autoHint('deps', dependencies)}
              </label>
              <TagInput
                id="f-deps"
                value={dependencies}
                onChange={setDependencies}
                suggestions={[]}
                placeholder="motion, clsx, tailwind-merge"
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="f-install">
                Install command
              </label>
              <input
                id="f-install"
                className="input mono"
                placeholder={dependencies.length ? `npm i ${dependencies.join(' ')}` : 'npx shadcn@latest add ...'}
                value={installCommand}
                onChange={(e) => setInstallCommand(e.target.value)}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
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

            <details className="field ref-fields" open={!!(refHtml || refCss)}>
              <summary className="label">
                Reference <span className="hint">HTML and CSS copied from a live site</span>
              </summary>
              <textarea
                className="input textarea mono"
                rows={4}
                spellCheck={false}
                aria-label="Reference HTML"
                placeholder="HTML"
                value={refHtml}
                onChange={(e) => setRefHtml(e.target.value)}
              />
              <textarea
                className="input textarea mono"
                rows={4}
                spellCheck={false}
                aria-label="Reference CSS"
                placeholder="CSS"
                value={refCss}
                onChange={(e) => setRefCss(e.target.value)}
              />
            </details>
          </>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
