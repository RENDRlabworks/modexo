import type { Entry } from '../types'
import { blobUrl, thumbPosition } from '../media'

/** A category's icon: a tiny picture of its newest component, or a dashed square while it has none. */
export function Cover({ entry }: { entry: Entry | null }) {
  if (!entry) return <span className="cover is-empty" aria-hidden="true" />
  return (
    <img
      className="cover"
      src={blobUrl(entry.thumb)}
      alt=""
      draggable={false}
      style={{ objectPosition: thumbPosition(entry.imageW, entry.imageH) }}
    />
  )
}
