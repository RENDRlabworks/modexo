import { memo, useState } from 'react'
import type { Entry } from '../types'
import { blobUrl, cardRatio, domainOf, thumbPosition } from '../media'
import { typeLabel } from '../taxonomy'
import { FilmIcon } from './Icons'

interface Props {
  entry: Entry
  onOpen: (id: string) => void
  isNew?: boolean
}

const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches

export const Card = memo(function Card({ entry, onOpen, isNew }: Props) {
  const domain = domainOf(entry.sourceUrl)
  const [playing, setPlaying] = useState(false)
  const ratio = cardRatio(entry.imageW, entry.imageH)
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
        if (entry.clip && finePointer()) setPlaying(true)
      }}
      onPointerLeave={() => setPlaying(false)}
      onPointerDown={preload}
      onFocus={() => entry.clip && finePointer() && setPlaying(true)}
      onBlur={() => setPlaying(false)}
    >
      <div className="card-thumb" style={{ aspectRatio: `1 / ${ratio}` }}>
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
    </button>
  )
})
