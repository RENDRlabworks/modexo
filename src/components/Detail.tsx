import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Entry } from '../types'
import { blobUrl, domainOf, formatSeconds, thumbPosition } from '../media'
import { CodeBlock } from './CodeBlock'
import { CopyButton } from './CopyButton'
import { ExternalIcon, PencilIcon, TrashIcon, XIcon } from './Icons'

const OPEN_MS = 480
const CLOSE_MS = 360
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'

interface Props {
  entry: Entry
  closeSignal: number
  requestClose: () => void
  onClosed: (deleted: boolean) => void
  onEdit: () => void
  onTag: (tag: string) => void
  onCopyError: () => void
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

const CARD_THUMB_RADIUS = '5px 5px 0 0'
const CARD_RADIUS = '6px'

export function Detail({ entry, closeSignal, requestClose, onClosed, onEdit, onTag, onCopyError }: Props) {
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

  const thumbUrl = blobUrl(entry.thumb)
  const thumbPos = thumbPosition(entry.imageW, entry.imageH)
  const hasClip = !!entry.clip
  const mw = hasClip && entry.clipW ? entry.clipW : entry.imageW
  const mh = hasClip && entry.clipH ? entry.clipH : entry.imageH
  const ratio = mw / mh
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
              <button
                type="button"
                className={`btn btn-sm btn-danger${confirmDelete ? ' is-armed' : ''}`}
                onClick={() => (confirmDelete ? runClose(true) : setConfirmDelete(true))}
                aria-label={confirmDelete ? 'Tap again to delete' : 'Delete'}
              >
                <TrashIcon />
                {confirmDelete ? <span>Tap again to delete</span> : <span className="label-wide">Delete</span>}
              </button>
            </div>
          </div>

          <div className="detail-stage">
            <div
              ref={mediaRef}
              className={`detail-media${landed ? ' is-landed' : ''}`}
              style={{ width: `min(100%, calc(var(--media-max-h) * ${ratio}))`, aspectRatio: `${mw} / ${mh}` }}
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
            </div>
          </div>

          <div className="detail-body" data-chrome>
            <h2 className="detail-title">{title}</h2>
            <a className="source-link" href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">
              <ExternalIcon />
              <span className="source-domain">{domain}</span>
              <span className="source-path">{entry.sourceUrl.replace(/^https?:\/\/(www\.)?[^/]+/, '').replace(/\/$/, '')}</span>
            </a>
            {entry.tags.length > 0 && (
              <div className="detail-tags">
                {entry.tags.map((t) => (
                  <button key={t} type="button" className="chip chip-sm" onClick={() => onTag(t)}>
                    {t}
                  </button>
                ))}
              </div>
            )}

            <section className="detail-section">
              <h3>Code</h3>
              {entry.code ? (
                <CodeBlock code={entry.code} lang={entry.codeLang} onCopyError={onCopyError} />
              ) : (
                <button type="button" className="empty-slot" onClick={onEdit}>
                  No code yet. Add a snippet
                </button>
              )}
            </section>

            <section className="detail-section">
              <h3>
                Prompts {entry.prompts.length > 0 && <span className="count">{entry.prompts.length}</span>}
              </h3>
              {entry.prompts.length ? (
                <ol className="prompt-list-view">
                  {entry.prompts.map((p, i) => (
                    <li key={i} className="prompt-card">
                      <p>{p}</p>
                      <CopyButton text={p} iconOnly ariaLabel={`Copy prompt ${i + 1}`} onError={onCopyError} />
                    </li>
                  ))}
                </ol>
              ) : (
                <button type="button" className="empty-slot" onClick={onEdit}>
                  No prompts yet. Add one
                </button>
              )}
            </section>

            <p className="detail-meta">
              Added {fmt.format(entry.createdAt)}
              {entry.updatedAt - entry.createdAt > 60_000 && <> · Edited {fmt.format(entry.updatedAt)}</>}
              {hasClip && <> · {formatSeconds(entry.clipDuration)} clip</>}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
