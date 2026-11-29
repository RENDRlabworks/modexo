import { memo } from 'react'
import type { Entry } from '../types'
import { blobUrl, domainOf, thumbPosition } from '../media'
import { FilmIcon } from './Icons'

interface Props {
  entry: Entry
  onOpen: (id: string) => void
  isNew?: boolean
}

export const Card = memo(function Card({ entry, onOpen, isNew }: Props) {
  const domain = domainOf(entry.sourceUrl)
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
      onPointerEnter={preload}
      onPointerDown={preload}
    >
      <div className="card-thumb">
        <img
          src={blobUrl(entry.thumb)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          style={{ objectPosition: thumbPosition(entry.imageW, entry.imageH) }}
        />
        {entry.clip && (
          <span className="card-badge" aria-label="Has clip">
            <FilmIcon size={12} />
          </span>
        )}
      </div>
      <div className="card-caption">
        <span className="card-name">{entry.name || domain}</span>
        {entry.name && <span className="card-domain">{domain}</span>}
      </div>
    </button>
  )
})
