import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Entry } from '../types'

interface Props {
  items: Entry[]
  /** Which view this is. Cards only slide while it stays the same. */
  view: string
  /** The least width of a card, in CSS pixels. */
  size: number
  render: (e: Entry) => ReactNode
}

interface Spot {
  x: number
  y: number
}

/** The cards in even columns. When one joins or leaves, the others slide to their new places. */
export function Grid({ items, view, size, render }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef({ view: '', width: 0, size: 0, spots: new Map<string, Spot>() })

  useLayoutEffect(() => {
    const grid = ref.current!
    const width = grid.clientWidth
    const was = last.current
    const spots = new Map<string, Spot>()
    const slide = was.view === view && was.width === width && was.size === size && !matchMedia('(prefers-reduced-motion: reduce)').matches
    const top = grid.getBoundingClientRect().top
    for (const el of grid.children as HTMLCollectionOf<HTMLElement>) {
      const id = el.dataset.card!
      const to = { x: el.offsetLeft, y: el.offsetTop }
      spots.set(id, to)
      const from = slide ? was.spots.get(id) : undefined
      if (!from || (from.x === to.x && from.y === to.y)) continue
      // Only what can be seen moving, before or after.
      const seen = (s: Spot) => top + s.y > -el.offsetHeight && top + s.y < innerHeight
      if (!seen(from) && !seen(to)) continue
      el.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: 'none' }], {
        duration: 320,
        easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
      })
    }
    last.current = { view, width, size, spots }
  }, [items, view, size])

  return (
    <div ref={ref} className="grid" style={{ ['--card' as string]: `${size}px` }}>
      {items.map(render)}
    </div>
  )
}
