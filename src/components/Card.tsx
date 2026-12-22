import { memo, useState, type DragEvent } from 'react'
import type { Entry } from '../types'
import { CARD_RATIO, backdrop, blobUrl, domainOf, showsWhole, thumbPosition, titleOf } from '../media'
import { FilmIcon, PlusIcon } from './Icons'

/** What a card carries while it is dragged onto a category or project. */
export const CARD_DRAG = 'application/x-modexo-component'

interface Props {
  entry: Entry
  onOpen: (id: string) => void
  /** Opens the list of categories next to the button given. */
  onCategory: (id: string, anchor: HTMLElement) => void
  onDrag: (id: string | null) => void
  isNew?: boolean
}

const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches

/** A small copy of the picture to carry, in place of the browser's see-through copy of the whole card. */
function dragPicture(e: DragEvent<HTMLElement>) {
  const el = e.currentTarget.querySelector('.card-thumb')!.cloneNode(true) as HTMLElement
  el.classList.add('card-carry')
  el.querySelectorAll(':not(img)').forEach((n) => n.remove())
  document.body.append(el)
  e.dataTransfer.setDragImage(el, 20, 20)
  setTimeout(() => el.remove())
}

export const Card = memo(function Card({ entry, onOpen, onCategory, onDrag, isNew }: Props) {
  const domain = domainOf(entry.sourceUrl)
  const name = titleOf(entry)
  const whole = showsWhole(entry.imageW, entry.imageH)
  const [around, setAround] = useState(() => backdrop(entry.thumb))
  const [playing, setPlaying] = useState(false)
  const start = () => entry.clip && finePointer() && setPlaying(true)
  const stop = () => setPlaying(false)
  const preload = () => {
    new Image().src = blobUrl(entry.image)
  }
  return (
    <article
      className={`card${isNew ? ' is-new' : ''}`}
      data-card={entry.id}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(CARD_DRAG, entry.id)
        e.dataTransfer.effectAllowed = 'copyMove'
        dragPicture(e)
        stop()
        onDrag(entry.id)
      }}
      onDragEnd={() => onDrag(null)}
    >
      <button
        type="button"
        className="card-open"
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
        <div
          className={`card-thumb${whole ? ' is-whole' : ''}`}
          style={{ aspectRatio: `1 / ${CARD_RATIO}`, backgroundImage: whole ? around : undefined }}
        >
          <img
            src={blobUrl(entry.thumb)}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            style={{ objectPosition: thumbPosition(entry.imageW, entry.imageH) }}
            onLoad={whole ? (e) => setAround(backdrop(entry.thumb, e.currentTarget)) : undefined}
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
            <span className="card-badge" aria-label="Has a clip">
              <FilmIcon size={12} />
            </span>
          )}
        </div>
        <span className="card-name">{name}</span>
      </button>
      <div className="card-meta">
        <button
          type="button"
          className={`card-cat${entry.category ? '' : ' is-none'}`}
          aria-haspopup="dialog"
          aria-label={entry.category ? `Category: ${entry.category}. Change it` : `Add a category to ${name}`}
          onClick={(e) => onCategory(entry.id, e.currentTarget)}
        >
          {!entry.category && <PlusIcon size={12} />}
          <span>{entry.category || 'Add category'}</span>
        </button>
        {domain && entry.name && <span className="card-domain">{domain}</span>}
      </div>
    </article>
  )
})
