import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

interface Props<T> {
  items: T[]
  /** Card height over width, used to balance columns without measuring. */
  ratioOf: (item: T) => number
  keyOf: (item: T) => string
  render: (item: T) => ReactNode
  /** Target column width in CSS pixels. */
  columnWidth: number
  gap: number
  /** Fixed height under each image, such as a caption. */
  extra: number
  /** Height added to one item on top of `extra`, like a search hint. */
  extraOf?: (item: T) => number
  minColumns?: number
}

/**
 * Masonry that keeps reading order across rows: each item goes into the currently shortest
 * column. Heights come from known aspect ratios, so nothing has to render before layout.
 */
export function Masonry<T>({ items, ratioOf, keyOf, render, columnWidth, gap, extra, extraOf, minColumns = 2 }: Props<T>) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const count = Math.max(minColumns, Math.floor((width + gap) / (columnWidth + gap)) || minColumns)
  const columns = useMemo(() => {
    const cols: T[][] = Array.from({ length: count }, () => [])
    const heights = new Array(count).fill(0)
    const colW = width ? (width - gap * (count - 1)) / count : columnWidth
    for (const item of items) {
      let shortest = 0
      for (let i = 1; i < count; i++) if (heights[i] < heights[shortest] - 1) shortest = i
      cols[shortest].push(item)
      heights[shortest] += colW * ratioOf(item) + extra + (extraOf?.(item) ?? 0) + gap
    }
    return cols
  }, [items, count, width, gap, extra, extraOf, columnWidth, ratioOf])

  return (
    <div className="masonry" ref={ref} style={{ gap }}>
      {columns.map((col, i) => (
        <div key={i} className="masonry-col" style={{ gap }}>
          {col.map((item) => (
            <div key={keyOf(item)} className="masonry-item">
              {render(item)}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
