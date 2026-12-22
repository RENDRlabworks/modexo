import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Category, Entry, Project } from '../types'
import { MAX_RATIO, blobUrl, domainOf, thumbPosition, titleOf } from '../media'
import { langForFile } from '../highlight'
import { copyImage, entryBundle } from '../bundle'
import { CodeBlock } from './CodeBlock'
import { CopyButton } from './CopyButton'
import { Cover } from './Cover'
import { KebabMenu } from './Dropdown'
import { CategoryPicker, Picker } from './Picker'
import {
  CheckIcon,
  ChevronIcon,
  DownloadIcon,
  ExternalIcon,
  FolderIcon,
  ImageIcon,
  PencilIcon,
  PlusIcon,
  SparkleIcon,
  TrashIcon,
  XIcon,
} from './Icons'

const CARD_RADIUS = '10px'
const OPEN_MS = 480
const CLOSE_MS = 360
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'

interface Props {
  entry: Entry
  categories: Category[]
  closeSignal: number
  requestClose: () => void
  onClosed: (deleted: boolean) => void
  onEdit: () => void
  onCategory: (category: string) => void
  onTag: (tag: string) => void
  onCopyError: () => void
  /** Saves the component as a folder for AI tools (a zip). */
  onDownload: () => void
  /** The component's note in the project it was opened from, for Copy for AI. */
  projectNote?: string
  projects: Project[]
  onAddToProject: (projectId: string) => void
  /** Makes a project with this component in it. */
  onNewProject: (name: string) => void
  onRemoveFromProject: (projectId: string) => void
  onProjectNote: (projectId: string, note: string) => void
  onOpenProject: (projectId: string) => void
}

function ProjectNote({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <textarea
      className="input textarea project-note"
      rows={1}
      placeholder="How it is used in this project"
      aria-label="Note for this project"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text.trim() !== value && onSave(text.trim())}
    />
  )
}

/** Copies the picture itself, for pasting into a chat or a design file. */
function CopyPicture({ image, labeled, onError }: { image: Blob; labeled: boolean; onError: () => void }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      className={`btn btn-cta copy-btn${labeled ? '' : ' btn-icon'}${copied ? ' is-copied' : ''}`}
      aria-label={labeled ? undefined : copied ? 'Picture copied' : 'Copy picture'}
      title={labeled ? undefined : 'Copy picture'}
      onClick={async () => {
        if (!(await copyImage(image))) return onError()
        setCopied(true)
        clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setCopied(false), 1600)
      }}
    >
      {copied ? <CheckIcon /> : <ImageIcon />}
      {labeled && <span>{copied ? 'Copied' : 'Copy picture'}</span>}
    </button>
  )
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** The card, and where its picture is: in all of its frame, or less of it when the picture is shown whole. */
function findCard(id: string) {
  const card = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`)
  const whole = card?.querySelector<HTMLElement>('.card-thumb.is-whole img')
  const thumb = whole ?? card?.querySelector<HTMLElement>('.card-thumb') ?? null
  return { card, thumb, radius: whole ? '0px' : CARD_RADIUS }
}

function inViewport(r: DOMRect) {
  return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width > 0
}

function insetFor(panel: DOMRect, r: DOMRect, radius: string) {
  return `inset(${r.top - panel.top}px ${panel.right - r.right}px ${panel.bottom - r.bottom}px ${r.left - panel.left}px round ${radius})`
}

function rectFrame(r: DOMRect, radius: string): Keyframe {
  return { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: radius }
}

function makeGhost(src: string, r: DOMRect, radius: string, position: string) {
  const g = document.createElement('div')
  g.className = 'ghost'
  Object.assign(g.style, rectFrame(r, radius))
  const img = document.createElement('img')
  img.src = src
  img.alt = ''
  img.style.objectPosition = position
  g.append(img)
  document.body.append(g)
  return g
}

export function Detail({
  entry,
  categories,
  closeSignal,
  requestClose,
  onClosed,
  onEdit,
  onCategory,
  onTag,
  onCopyError,
  onDownload,
  projectNote,
  projects,
  onAddToProject,
  onNewProject,
  onRemoveFromProject,
  onProjectNote,
  onOpenProject,
}: Props) {
  const scrimRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const mediaRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  const initialSignal = useRef(closeSignal)
  const closing = useRef(false)
  const [landed, setLanded] = useState(false)
  const [picking, setPicking] = useState<{ what: 'category' | 'project'; anchor: HTMLElement } | null>(null)
  const [fileIndex, setFileIndex] = useState(0)
  const file = entry.files[Math.min(fileIndex, entry.files.length - 1)]
  const inProject = (p: Project) => p.items.some((i) => i.entryId === entry.id)
  const memberOf = projects.filter(inProject)

  const thumbUrl = blobUrl(entry.thumb)
  const thumbPos = thumbPosition(entry.imageW, entry.imageH)
  const hasClip = !!entry.clip
  const mw = hasClip && entry.clipW ? entry.clipW : entry.imageW
  const mh = hasClip && entry.clipH ? entry.clipH : entry.imageH
  const ratio = mw / mh
  // Full page pictures are too tall to fit, so they scroll inside the stage instead of shrinking.
  const tall = !hasClip && mh / mw > MAX_RATIO
  const domain = domainOf(entry.sourceUrl)
  const title = titleOf(entry)

  const chrome = () => Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[data-chrome]') ?? [])

  const reveal = () => {
    const media = mediaRef.current
    if (!media) return Promise.resolve()
    const ready: Promise<unknown> = hasClip
      ? new Promise<void>((res) => {
          const v = videoRef.current
          if (!v || v.readyState >= 2) return res()
          v.addEventListener('loadeddata', () => res(), { once: true })
        })
      : imgRef.current?.decode().catch(() => {}) ?? Promise.resolve()
    return Promise.race([ready, new Promise((r) => setTimeout(r, 500))]).then(() => {
      setLanded(true)
      videoRef.current?.play().catch(() => {})
    })
  }

  // Open: grow the card into the panel while a ghost of the screenshot flies to its new spot.
  useLayoutEffect(() => {
    const panel = panelRef.current!
    const media = mediaRef.current!
    const scrim = scrimRef.current!
    closeBtnRef.current?.focus({ preventScroll: true })
    const { card, thumb, radius } = findCard(entry.id)
    if (!card || !thumb || reducedMotion() || !inViewport(thumb.getBoundingClientRect())) {
      panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' })
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' })
      reveal()
      return
    }
    const pr = panel.getBoundingClientRect()
    const cr = card.getBoundingClientRect()
    const from = thumb.getBoundingClientRect()
    const to = media.getBoundingClientRect()
    const mediaRadius = getComputedStyle(media).borderRadius || '0px'
    const panelRadius = getComputedStyle(panel).borderRadius || '0px'
    const ghost = makeGhost(thumbUrl, from, radius, thumbPos)
    card.style.visibility = 'hidden'
    const opts: KeyframeAnimationOptions = { duration: OPEN_MS, easing: EASE }
    const flight = ghost.animate([rectFrame(from, radius), rectFrame(to, mediaRadius)], {
      ...opts,
      fill: 'forwards',
    })
    panel.animate(
      [{ clipPath: insetFor(pr, cr, CARD_RADIUS) }, { clipPath: `inset(0px 0px 0px 0px round ${panelRadius})` }],
      opts,
    )
    scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS * 0.7, easing: 'ease-out' })
    for (const el of chrome()) {
      el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], {
        duration: 260,
        delay: OPEN_MS * 0.4,
        easing: 'ease-out',
        fill: 'backwards',
      })
    }
    let cancelled = false
    flight.finished
      .then(() => {
        if (cancelled) return
        card.style.visibility = ''
        return reveal().then(() => {
          // Let the real media paint before removing the stand-in.
          setTimeout(() => ghost.remove(), hasClip ? 200 : 40)
        })
      })
      .catch(() => ghost.remove())
    return () => {
      cancelled = true
      card.style.visibility = ''
      ghost.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const runClose = (deleted: boolean) => {
    if (closing.current) return
    closing.current = true
    const panel = panelRef.current!
    const media = mediaRef.current!
    const scrim = scrimRef.current!
    videoRef.current?.pause()
    const { card, thumb, radius } = findCard(entry.id)
    const mr = media.getBoundingClientRect()
    const fade = () => {
      const o: KeyframeAnimationOptions = { duration: 160, easing: 'ease-in', fill: 'forwards' }
      scrim.animate([{ opacity: 1 }, { opacity: 0 }], o)
      panel
        .animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.985)' }], o)
        .finished.then(() => onClosed(deleted))
    }
    if (deleted || !card || !thumb || reducedMotion() || !inViewport(mr) || !inViewport(thumb.getBoundingClientRect())) {
      fade()
      return
    }
    const pr = panel.getBoundingClientRect()
    const cr = card.getBoundingClientRect()
    const to = thumb.getBoundingClientRect()
    const mediaRadius = getComputedStyle(media).borderRadius || '0px'
    const panelRadius = getComputedStyle(panel).borderRadius || '0px'
    const ghost = makeGhost(thumbUrl, mr, mediaRadius, thumbPos)
    setLanded(false)
    card.style.visibility = 'hidden'
    const opts: KeyframeAnimationOptions = { duration: CLOSE_MS, easing: EASE, fill: 'forwards' }
    const flight = ghost.animate([rectFrame(mr, mediaRadius), rectFrame(to, radius)], opts)
    panel.animate(
      [{ clipPath: `inset(0px 0px 0px 0px round ${panelRadius})` }, { clipPath: insetFor(pr, cr, CARD_RADIUS) }],
      opts,
    )
    scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CLOSE_MS, easing: 'ease-out', fill: 'forwards' })
    for (const el of chrome()) el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' })
    flight.finished.finally(() => {
      card.style.visibility = ''
      // Remove after React unmounts the panel so nothing flashes.
      requestAnimationFrame(() => ghost.remove())
      onClosed(false)
    })
  }

  useEffect(() => {
    if (closeSignal !== initialSignal.current) runClose(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeSignal])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [requestClose])

  const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
  const category = categories.find((c) => c.name === entry.category)

  return (
    <div className="detail-layer">
      <div className="scrim" ref={scrimRef} onClick={requestClose} />
      <div className="detail-panel" ref={panelRef} role="dialog" aria-modal="true" aria-label={title}>
        <div className="detail-scroll">
          <div className="detail-bar" data-chrome>
            <button
              ref={closeBtnRef}
              type="button"
              className="btn btn-icon btn-invisible"
              aria-label="Close"
              onClick={requestClose}
            >
              <XIcon />
            </button>
            <span className="detail-bar-title">{title}</span>
            <div className="detail-actions" ref={actionsRef}>
              <button type="button" className="btn btn-sm" onClick={onEdit}>
                <PencilIcon /> Edit
              </button>
              <KebabMenu
                label="More actions"
                items={[
                  {
                    label: 'Add to project',
                    icon: <FolderIcon />,
                    run: () =>
                      setPicking({ what: 'project', anchor: actionsRef.current!.querySelector<HTMLElement>('[aria-haspopup]')! }),
                  },
                  { label: 'Download for AI', icon: <DownloadIcon />, run: onDownload },
                  { label: 'Delete', icon: <TrashIcon />, danger: true, run: () => runClose(true) },
                ]}
              />
            </div>
          </div>

          <div className={`detail-stage${tall ? ' is-tall' : ''}`}>
            <div
              ref={mediaRef}
              className={`detail-media${landed ? ' is-landed' : ''}`}
              style={{ ['--ratio' as string]: ratio, ['--own' as string]: `${mw}px`, aspectRatio: `${mw} / ${mh}` }}
            >
              {hasClip ? (
                <video
                  ref={videoRef}
                  src={blobUrl(entry.clip!)}
                  muted
                  loop
                  playsInline
                  preload="auto"
                  controls={false}
                  onClick={(e) => {
                    const v = e.currentTarget
                    if (v.paused) v.play().catch(() => {})
                    else v.pause()
                  }}
                  aria-label={`Clip of ${title}`}
                />
              ) : (
                <img ref={imgRef} src={blobUrl(entry.image)} alt={`Picture of ${title}`} />
              )}
            </div>
          </div>

          <div className="detail-side" data-chrome>
            <div className="detail-head">
              <h2 className="detail-title">{title}</h2>
              <div className="detail-about">
                <button
                  type="button"
                  className={`cat-btn${entry.category ? '' : ' is-none'}`}
                  aria-haspopup="dialog"
                  aria-label={entry.category ? `Category: ${entry.category}. Change it` : undefined}
                  onClick={(e) => setPicking({ what: 'category', anchor: e.currentTarget })}
                >
                  {entry.category ? <Cover entry={category?.cover ?? entry} /> : <PlusIcon />}
                  <span>{entry.category || 'Add category'}</span>
                  {entry.category && <ChevronIcon className="cat-btn-chevron" size={14} />}
                </button>
                {entry.sourceUrl && (
                  <a className="source-link" href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">
                    <span className="source-domain">{domain}</span>
                    <span className="source-path">
                      {entry.sourceUrl.replace(/^https?:\/\/(www\.)?[^/]+/, '').replace(/\/$/, '')}
                    </span>
                    <ExternalIcon />
                  </a>
                )}
              </div>
              <div className="detail-cta">
                {(file || entry.notes) && (
                  <CopyButton
                    text=""
                    getText={() => entryBundle(entry, { note: projectNote })}
                    label="Copy for AI"
                    icon={<SparkleIcon />}
                    className="btn-accent btn-cta"
                    onError={onCopyError}
                  />
                )}
                {file && <CopyButton text={file.content} label="Copy code" className="btn-cta" onError={onCopyError} />}
                <CopyPicture image={entry.image} labeled={!file && !entry.notes} onError={onCopyError} />
              </div>
            </div>

            <div className="detail-body">
              {entry.notes && (
                <section className="detail-section">
                  <h3>Notes</h3>
                  <div className="detail-notes">
                    <p>{entry.notes}</p>
                    <CopyButton text={entry.notes} iconOnly ariaLabel="Copy notes" onError={onCopyError} />
                  </div>
                </section>
              )}

              {file && (
                <section className="detail-section">
                  <h3>Code</h3>
                  {entry.files.length > 1 && (
                    <div className="file-tabs" role="tablist" aria-label="Files">
                      {entry.files.map((f, i) => (
                        <button
                          key={i}
                          type="button"
                          role="tab"
                          aria-selected={f === file}
                          className={`file-tab${f === file ? ' is-on' : ''}`}
                          onClick={() => setFileIndex(i)}
                        >
                          {f.name || `File ${i + 1}`}
                        </button>
                      ))}
                    </div>
                  )}
                  <CodeBlock
                    key={fileIndex}
                    code={file.content}
                    lang={langForFile(file)}
                    name={entry.files.length > 1 ? undefined : file.name}
                    onCopyError={onCopyError}
                  />
                </section>
              )}

              {!file && !entry.notes && (
                <button type="button" className="empty-slot" onClick={onEdit}>
                  <PlusIcon /> Add code or notes
                </button>
              )}

              {entry.tags.length > 0 && (
                <section className="detail-section">
                  <h3>Tags</h3>
                  <div className="detail-tags">
                    {entry.tags.map((t) => (
                      <button key={t} type="button" className="chip chip-sm" onClick={() => onTag(t)}>
                        {t}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {memberOf.length > 0 && (
                <section className="detail-section">
                  <h3>Projects</h3>
                  <ul className="project-links">
                    {memberOf.map((p) => (
                      <li key={p.id} className="project-link">
                        <div className="project-link-head">
                          <button type="button" className="project-link-name" onClick={() => onOpenProject(p.id)}>
                            {p.name || 'Untitled project'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-icon btn-invisible btn-sm"
                            aria-label={`Remove from ${p.name || 'project'}`}
                            onClick={() => onRemoveFromProject(p.id)}
                          >
                            <XIcon />
                          </button>
                        </div>
                        <ProjectNote
                          value={p.items.find((i) => i.entryId === entry.id)?.note ?? ''}
                          onSave={(note) => onProjectNote(p.id, note)}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <p className="detail-meta">
                Added {fmt.format(entry.createdAt)}
                {entry.updatedAt - entry.createdAt > 60_000 && <> · Edited {fmt.format(entry.updatedAt)}</>}
              </p>
            </div>
          </div>
        </div>
      </div>

      {picking?.what === 'category' && (
        <CategoryPicker
          anchor={picking.anchor}
          categories={categories}
          value={entry.category}
          onPick={onCategory}
          onClose={() => setPicking(null)}
        />
      )}
      {picking?.what === 'project' && (
        <Picker
          anchor={picking.anchor}
          title="Add to project"
          placeholder="Find or create a project"
          options={projects
            .filter((p) => !inProject(p))
            .map((p) => ({ value: p.id, label: p.name || 'Untitled project', icon: <FolderIcon /> }))}
          onPick={onAddToProject}
          toCreate={(text) =>
            projects.some((p) => p.name.toLowerCase() === text.trim().toLowerCase()) ? '' : text.trim()
          }
          onCreate={onNewProject}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  )
}
