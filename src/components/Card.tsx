import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { Entry } from '../types'
import { CARD_RATIO, blobUrl, domainOf, thumbPosition } from '../media'
import { typeLabel } from '../taxonomy'
import type { Hit } from '../search'
import { canRunLive } from '../live'
import { FilmIcon } from './Icons'
import { HoverLive } from './HoverLive'
import { Marked } from './Marked'

interface Props {
  entry: Entry
  onOpen: (id: string) => void
  isNew?: boolean
  /** Where a search matched, when the card itself doesn't show it. */
  hit?: Hit | null
}

const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches

/** How long the pointer rests on a card before its component starts running, so sweeping across the grid starts nothing. */
const LIVE_DELAY_MS = 250

export const Card = memo(function Card({ entry, onOpen, isNew, hit }: Props) {
  const domain = domainOf(entry.sourceUrl)
  const [playing, setPlaying] = useState(false)
  const [live, setLive] = useState(false)
  const timer = useRef(0)
  // A recorded clip shows on hover as it always has; without one, the saved code runs live.
  const runs = useMemo(() => !entry.clip && canRunLive(entry.files), [entry.clip, entry.files])
  const start = () => {
    if (!finePointer()) return
    if (entry.clip) setPlaying(true)
    else if (runs) {
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setLive(true), LIVE_DELAY_MS)
    }
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  const stop = () => {
    clearTimeout(timer.current)
    setPlaying(false)
    setLive(false)
  }
  const preload = () => {
    const img = new Image()
    img.src = blobUrl(entry.image)
  }
  return (
    <button
      type="button"
      className={`card${isNew ? ' is-new' : ''}`}
      data-card={entry.id}
      onClick={() => onOpen(entry.id)}
      onPointerEnter={() => {
        preload()
        start()
      }}
      onPointerLeave={stop}
      onPointerDown={preload}
      onFocus={start}
      onBlur={stop}
    >
      <div className="card-thumb" style={{ aspectRatio: `1 / ${CARD_RATIO}` }}>
        <img
          src={blobUrl(entry.thumb)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          style={{ objectPosition: thumbPosition(entry.imageW, entry.imageH) }}
        />
        {playing && entry.clip && (
          <video
            className="card-clip"
            src={blobUrl(entry.clip)}
            muted
            loop
            autoPlay
            playsInline
            aria-hidden="true"
            onCanPlay={(e) => e.currentTarget.classList.add('is-ready')}
          />
        )}
        {live && <HoverLive entry={entry} />}
        {entry.clip && (
          <span className="card-badge" aria-label="Has clip">
            <FilmIcon size={12} />
          </span>
        )}
      </div>
      <div className="card-caption">
        <span className="card-name">{entry.name || domain}</span>
        <span className="card-meta">{entry.type ? typeLabel(entry.type) : domain}</span>
      </div>
      {hit && (
        <div className="card-hit">
          <span className="card-hit-where">{hit.label}</span>
          {hit.snippet && (
            <span className={`card-hit-text${hit.where === 'prompt' ? '' : ' is-code'}`}>
              <Marked text={hit.snippet} term={hit.term} />
            </span>
          )}
        </div>
      )}
    </button>
  )
})
