import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Entry, Project } from '../types'
import { MAX_CARD_RATIO, blobUrl, domainOf, formatSeconds, thumbPosition } from '../media'
import { langForFile } from '../highlight'
import { licenseLabel, typeLabel } from '../taxonomy'
import { copyImage, entryBundle, installFor } from '../bundle'
import type { Hit } from '../search'
import { canRunLive } from '../live'
import { CodeBlock } from './CodeBlock'
import { LivePreview, type LiveStatus } from './LivePreview'
import { Customize } from './Customize'
import type { Control } from '../props'
import { Marked } from './Marked'
import { CopyButton } from './CopyButton'
import { CheckIcon, DownloadIcon, ExternalIcon, ImageIcon, PencilIcon, PlusIcon, SparkleIcon, TrashIcon, XIcon } from './Icons'

const OPEN_MS = 480
const CLOSE_MS = 360
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'

interface Props {
  entry: Entry
  /** Where the current search matched: the detail opens there with the match marked. */
  hit?: Hit | null
  closeSignal: number
  requestClose: () => void
  onClosed: (deleted: boolean) => void
  onEdit: () => void
  onTag: (tag: string) => void
  onCopyError: () => void
  /** Saves the entry as a folder for AI tools (a zip). */
  onDownload: () => Promise<void>
  /** The entry's note in the project being looked at, for Copy for AI. */
  projectNote?: string
  projects: Project[]
  onAddToProject: (projectId: string) => void
  onRemoveFromProject: (projectId: string) => void
  onProjectNote: (projectId: string, note: string) => void
  onNewProject: () => void
  onOpenProject: (projectId: string) => void
}

type DetailTab = 'customize' | 'code' | 'prompts' | 'details' | 'reference'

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

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function findCard(id: string) {
  const card = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`)
  const thumb = card?.querySelector<HTMLElement>('.card-thumb') ?? null
  return { card, thumb }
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

const CARD_THUMB_RADIUS = '10px'
const CARD_RADIUS = '10px'

export function Detail({
  entry,
  hit,
  closeSignal,
  requestClose,
  onClosed,
  onEdit,
  onTag,
  onCopyError,
  onDownload,
  projectNote,
  projects,
  onAddToProject,
  onRemoveFromProject,
  onProjectNote,
  onNewProject,
  onOpenProject,
}: Props) {
  const scrimRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const mediaRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const initialSignal = useRef(closeSignal)
  const closing = useRef(false)
  const [landed, setLanded] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [shotCopied, setShotCopied] = useState(false)
  const [downloading, setDownloading] = useState(false)
  // Live preview: the saved code running in a sandbox, shown over the screenshot once it renders.
  const runnable = canRunLive(entry.files)
  const [view, setView] = useState<'live' | 'shot'>('live')
  const [live, setLive] = useState<{ status: LiveStatus; message?: string }>({ status: 'loading' })
  const [liveRun, setLiveRun] = useState(0)
  const [play, setPlay] = useState<{ controls: Control[]; component: string }>({ controls: [], component: '' })
  const [values, setValues] = useState<Record<string, unknown>>({})
  const [replay, setReplay] = useState(0)
  /** Whether the person picked a tab, so the playground arriving doesn't switch away from it. */
  const tabPicked = useRef(false)
  // Opened from a search: start on the file or prompt that matched.
  const [opened] = useState(() => hit ?? null)
  const [fileIndex, setFileIndex] = useState(() => (opened?.where === 'file' ? opened.index : 0))
  const file = entry.files[Math.min(fileIndex, entry.files.length - 1)]
  const install = installFor(entry)
  const [tab, setTab] = useState<DetailTab>(() => {
    if (opened?.where === 'prompt') return 'prompts'
    if (opened?.where === 'reference') return 'reference'
    if (opened) return 'code'
    return entry.files.length ? 'code' : entry.prompts.length ? 'prompts' : 'details'
  })
  const mark = opened?.term
  const playable = runnable && view === 'live' && play.controls.length > 0 && live.status !== 'error'
  const tabs: { id: DetailTab; label: string; count?: number }[] = [
    ...(playable ? [{ id: 'customize' as const, label: 'Customize', count: play.controls.length }] : []),
    { id: 'code', label: 'Code', count: entry.files.length || undefined },
    { id: 'prompts', label: 'Prompts', count: entry.prompts.length || undefined },
    { id: 'details', label: 'Details' },
    ...(entry.reference ? [{ id: 'reference' as const, label: 'Reference' }] : []),
  ]
  const activeTab = tabs.some((t) => t.id === tab) ? tab : tab === 'customize' ? 'code' : 'details'
  const memberOf = projects.filter((p) => p.items.some((i) => i.entryId === entry.id))
  const notMemberOf = projects.filter((p) => !p.items.some((i) => i.entryId === entry.id))

  const thumbUrl = blobUrl(entry.thumb)
  const thumbPos = thumbPosition(entry.imageW, entry.imageH)
  const hasClip = !!entry.clip
  const mw = hasClip && entry.clipW ? entry.clipW : entry.imageW
  const mh = hasClip && entry.clipH ? entry.clipH : entry.imageH
  const ratio = mw / mh
  // Full page captures are too tall to fit, so they scroll inside the stage instead of shrinking.
  const tall = !hasClip && mh / mw > MAX_CARD_RATIO
  const domain = domainOf(entry.sourceUrl)
  const title = entry.name || domain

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
    const { card, thumb } = findCard(entry.id)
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
    const ghost = makeGhost(thumbUrl, from, CARD_THUMB_RADIUS, thumbPos)
    card.style.visibility = 'hidden'
    const opts: KeyframeAnimationOptions = { duration: OPEN_MS, easing: EASE }
    const flight = ghost.animate([rectFrame(from, CARD_THUMB_RADIUS), rectFrame(to, mediaRadius)], {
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
    const { card, thumb } = findCard(entry.id)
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
    const flight = ghost.animate([rectFrame(mr, mediaRadius), rectFrame(to, CARD_THUMB_RADIUS)], opts)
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

  useEffect(() => {
    if (!confirmDelete) return
    const t = setTimeout(() => setConfirmDelete(false), 3000)
    return () => clearTimeout(t)
  }, [confirmDelete])

  const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

  const deleteButton = (
    <button
      type="button"
      className={`btn btn-sm btn-danger${confirmDelete ? ' is-armed' : ''}`}
      onClick={() => (confirmDelete ? runClose(true) : setConfirmDelete(true))}
      aria-label={confirmDelete ? 'Tap again to delete' : 'Delete'}
    >
      <TrashIcon />
      {confirmDelete ? <span>Tap again to delete</span> : <span className="label-wide">Delete</span>}
    </button>
  )

  return (
    <div className="detail-layer">
      <div className="scrim" ref={scrimRef} onClick={requestClose} />
      <div className="detail-panel" ref={panelRef} role="dialog" aria-modal="true" aria-label={title}>
        <div className="detail-scroll" ref={scrollRef}>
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
            <div className="detail-actions">
              <button type="button" className="btn btn-sm" onClick={onEdit} aria-label="Edit">
                <PencilIcon /> <span className="label-wide">Edit</span>
              </button>
              {deleteButton}
            </div>
          </div>

          <div className={`detail-stage${tall ? ' is-tall' : ''}`}>
            <div
              ref={mediaRef}
              className={`detail-media${landed ? ' is-landed' : ''}`}
              style={{ ['--ratio' as string]: ratio, aspectRatio: `${mw} / ${mh}` }}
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
                <img ref={imgRef} src={blobUrl(entry.image)} alt={`Screenshot of ${title}`} />
              )}
              {runnable && landed && (
                <LivePreview
                  key={`${entry.updatedAt}-${liveRun}`}
                  files={entry.files}
                  source={entry.sourceUrl}
                  title={title}
                  visible={view === 'live'}
                  values={values}
                  replay={replay}
                  onStatus={(status, message) => setLive({ status, message })}
                  onControls={(controls, component) => {
                    setPlay({ controls, component })
                    if (controls.length && !tabPicked.current && !opened) setTab('customize')
                  }}
                  onEscape={requestClose}
                />
              )}
            </div>
            {runnable && (
              <div className="live-bar" data-chrome>
                {view === 'live' && live.status === 'error' && (
                  <p className="live-note" role="status">
                    <span>Can't run live. {live.message}</span>
                    <button type="button" className="live-retry" onClick={() => setLiveRun((n) => n + 1)}>
                      Retry
                    </button>
                  </p>
                )}
                <div className="segmented live-switch" role="radiogroup" aria-label="Preview">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={view === 'live'}
                    className={view === 'live' ? 'is-on' : ''}
                    onClick={() => setView('live')}
                  >
                    <span className={`live-dot is-${live.status}`} aria-hidden="true" />
                    Live
                    {live.status === 'loading' && <span className="sr-only">, loading</span>}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={view === 'shot'}
                    className={view === 'shot' ? 'is-on' : ''}
                    onClick={() => setView('shot')}
                  >
                    Screenshot
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="detail-side" data-chrome>
            <div className="detail-head">
              <h2 className="detail-title">{title}</h2>
              <a className="source-link" href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">
                <ExternalIcon />
                <span className="source-domain">{domain}</span>
                <span className="source-path">
                  {entry.sourceUrl.replace(/^https?:\/\/(www\.)?[^/]+/, '').replace(/\/$/, '')}
                </span>
              </a>
              <div className="detail-cta">
                <CopyButton
                  text=""
                  getText={() => entryBundle(entry, { note: projectNote })}
                  label="Copy for AI"
                  icon={<SparkleIcon />}
                  className="btn-accent btn-cta"
                  onError={onCopyError}
                />
                {entry.files.length === 1 && (
                  <CopyButton text={entry.files[0].content} label="Copy code" className="btn-cta" onError={onCopyError} />
                )}
                <button
                  type="button"
                  className={`btn btn-cta btn-icon copy-btn${shotCopied ? ' is-copied' : ''}`}
                  aria-label={shotCopied ? 'Screenshot copied' : 'Copy screenshot'}
                  title="Copy screenshot"
                  onClick={async () => {
                    if (!(await copyImage(entry.image))) return onCopyError()
                    setShotCopied(true)
                    setTimeout(() => setShotCopied(false), 1600)
                  }}
                >
                  {shotCopied ? <CheckIcon /> : <ImageIcon />}
                </button>
                <button
                  type="button"
                  className="btn btn-cta btn-icon"
                  aria-label="Download for AI"
                  title="Download for AI: a folder with a README, the screenshot and the code"
                  disabled={downloading}
                  onClick={async () => {
                    setDownloading(true)
                    try {
                      await onDownload()
                    } finally {
                      setDownloading(false)
                    }
                  }}
                >
                  <DownloadIcon />
                </button>
              </div>
            </div>

            <div className="detail-tabs" role="tablist" aria-label="Sections">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`dtab-${t.id}`}
                  aria-selected={activeTab === t.id}
                  aria-controls={`dpanel-${t.id}`}
                  className={`detail-tab${activeTab === t.id ? ' is-on' : ''}`}
                  onClick={() => {
                    tabPicked.current = true
                    setTab(t.id)
                  }}
                >
                  {t.label}
                  {t.count !== undefined && <span className="count">{t.count}</span>}
                </button>
              ))}
            </div>

            <div className="detail-body" role="tabpanel" id={`dpanel-${activeTab}`} aria-labelledby={`dtab-${activeTab}`}>
              {activeTab === 'customize' && (
                <Customize
                  component={play.component}
                  controls={play.controls}
                  values={values}
                  onChange={(name, value) => setValues((v) => ({ ...v, [name]: value }))}
                  onReset={() => {
                    setValues({})
                    setReplay((n) => n + 1)
                  }}
                  onReplay={() => setReplay((n) => n + 1)}
                  onCopyError={onCopyError}
                />
              )}

              {activeTab === 'code' &&
                (file ? (
                  <>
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
                            {mark && f.content.toLowerCase().includes(mark) && (
                              <span className="file-tab-hit" aria-label="Matches your search" />
                            )}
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
                      mark={mark}
                    />
                    {install && (
                      <section className="detail-section">
                        <h3>Install</h3>
                        <CodeBlock code={install} lang="bash" name="Terminal" copyLabel="Copy" onCopyError={onCopyError} />
                      </section>
                    )}
                  </>
                ) : (
                  <>
                    <button type="button" className="empty-slot" onClick={onEdit}>
                      No code yet. Add files from Edit
                    </button>
                    {install && (
                      <section className="detail-section">
                        <h3>Install</h3>
                        <CodeBlock code={install} lang="bash" name="Terminal" copyLabel="Copy" onCopyError={onCopyError} />
                      </section>
                    )}
                  </>
                ))}

              {activeTab === 'prompts' &&
                (entry.prompts.length ? (
                  <ol className="prompt-list-view">
                    {entry.prompts.map((p, i) => (
                      <li key={i} className="prompt-card">
                        <p>{mark ? <Marked text={p} term={mark} /> : p}</p>
                        <CopyButton text={p} iconOnly ariaLabel={`Copy prompt ${i + 1}`} onError={onCopyError} />
                      </li>
                    ))}
                  </ol>
                ) : (
                  <button type="button" className="empty-slot" onClick={onEdit}>
                    No prompts yet. Add one from Edit
                  </button>
                ))}

              {activeTab === 'reference' && entry.reference && (
                <div className="ref-blocks">
                  <p className="detail-note">Rendered HTML and computed CSS copied from the live site. Good for matching the look, not production source.</p>
                  {entry.reference.html && (
                    <CodeBlock code={entry.reference.html} lang="xml" name="HTML" onCopyError={onCopyError} mark={mark} />
                  )}
                  {entry.reference.css && (
                    <CodeBlock code={entry.reference.css} lang="css" name="CSS" onCopyError={onCopyError} mark={mark} />
                  )}
                </div>
              )}

              {activeTab === 'details' && (
                <>
                  <dl className="detail-facts">
                    <div>
                      <dt>Type</dt>
                      <dd>{entry.type ? typeLabel(entry.type) : <span className="muted">Not set</span>}</dd>
                    </div>
                    <div>
                      <dt>Tech</dt>
                      <dd>{entry.tech.length ? entry.tech.join(', ') : <span className="muted">Not set</span>}</dd>
                    </div>
                    <div>
                      <dt>License</dt>
                      <dd>{licenseLabel(entry.license)}</dd>
                    </div>
                    {hasClip && (
                      <div>
                        <dt>Clip</dt>
                        <dd>{formatSeconds(entry.clipDuration)}</dd>
                      </div>
                    )}
                  </dl>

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

                  <section className="detail-section">
                    <h3>
                      Projects {memberOf.length > 0 && <span className="count">{memberOf.length}</span>}
                    </h3>
                    {memberOf.length > 0 && (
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
                    )}
                    <div className="project-add">
                      {notMemberOf.length > 0 && (
                        <select
                          className="select select-sm"
                          aria-label="Add to project"
                          value=""
                          onChange={(e) => e.target.value && onAddToProject(e.target.value)}
                        >
                          <option value="">Add to project</option>
                          {notMemberOf.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name || 'Untitled project'}
                            </option>
                          ))}
                        </select>
                      )}
                      <button type="button" className="btn btn-sm" onClick={onNewProject}>
                        <PlusIcon /> New project
                      </button>
                    </div>
                  </section>

                  <p className="detail-meta">
                    Added {fmt.format(entry.createdAt)}
                    {entry.updatedAt - entry.createdAt > 60_000 && <> · Edited {fmt.format(entry.updatedAt)}</>}
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
