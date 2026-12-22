import { useEffect, useRef } from 'react'
import type { Category } from '../types'
import { ALL, viewKey, type View } from '../view'

interface Props {
  categories: Category[]
  /** How many components have no category. */
  loose: number
  view: View | null
  onView: (v: View) => void
}

/** Phone only: the categories in a row that scrolls sideways, for moving between them with one tap. */
export function CategoryStrip({ categories, loose, view, onView }: Props) {
  const ref = useRef<HTMLElement>(null)
  const open = view && viewKey(view)

  useEffect(() => {
    const strip = ref.current!
    const chip = strip.querySelector<HTMLElement>('.is-active')
    if (chip) strip.scrollTo({ left: chip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' })
  }, [open])

  const chip = (v: View, label: string) => (
    <button
      key={viewKey(v)}
      type="button"
      className={`chip${viewKey(v) === open ? ' is-active' : ''}`}
      aria-current={viewKey(v) === open ? 'page' : undefined}
      onClick={() => onView(v)}
    >
      {label}
    </button>
  )
  return (
    <nav className="cat-strip" aria-label="Categories" ref={ref}>
      {chip(ALL, 'All')}
      {categories.map((c) => chip({ kind: 'category', name: c.name }, c.name))}
      {loose > 0 && chip({ kind: 'none' }, 'Uncategorized')}
    </nav>
  )
}
