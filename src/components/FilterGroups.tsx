import { useState } from 'react'
import { ChevronIcon } from './Icons'

export type FilterGroup = 'types' | 'tech' | 'tags'
export type Filters = Record<FilterGroup, string[]>
export const NO_FILTERS: Filters = { types: [], tech: [], tags: [] }
export const filterCount = (f: Filters) => f.types.length + f.tech.length + f.tags.length

export interface Facet {
  id: string
  label: string
  count: number
}

const TITLES: Record<FilterGroup, string> = { types: 'Type', tech: 'Tech', tags: 'Tags' }
const COLLAPSE_KEY = 'modexo:collapsed'
/** Long groups show this many until expanded. */
const PREVIEW = 8

function readCollapsed(): FilterGroup[] {
  try {
    const v = JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

interface Props {
  facets: Record<FilterGroup, Facet[]>
  filters: Filters
  onToggle: (group: FilterGroup, id: string) => void
}

export function FilterGroups({ facets, filters, onToggle }: Props) {
  const [collapsed, setCollapsed] = useState<FilterGroup[]>(readCollapsed)
  const [showAll, setShowAll] = useState<FilterGroup[]>([])

  const toggleGroup = (g: FilterGroup) => {
    const next = collapsed.includes(g) ? collapsed.filter((x) => x !== g) : [...collapsed, g]
    setCollapsed(next)
    try {
      localStorage.setItem(COLLAPSE_KEY, JSON.stringify(next))
    } catch {
      /* storage blocked */
    }
  }

  return (
    <>
      {(Object.keys(TITLES) as FilterGroup[]).map((g) => {
        const list = facets[g]
        if (!list.length) return null
        const open = !collapsed.includes(g)
        const active = filters[g]
        // Keep active filters visible even when the group is trimmed.
        const all = showAll.includes(g)
        const shown = all ? list : list.filter((f, i) => i < PREVIEW || active.includes(f.id))
        return (
          <section key={g} className="facet-group">
            <button
              type="button"
              className="facet-head"
              aria-expanded={open}
              onClick={() => toggleGroup(g)}
            >
              <ChevronIcon className={open ? 'is-open' : undefined} />
              <span>{TITLES[g]}</span>
              {active.length > 0 && <span className="facet-active">{active.length}</span>}
            </button>
            {open && (
              <ul className="facet-list">
                {shown.map((f) => {
                  const on = active.includes(f.id)
                  return (
                    <li key={f.id}>
                      <button
                        type="button"
                        className={`facet${on ? ' is-on' : ''}`}
                        aria-pressed={on}
                        onClick={() => onToggle(g, f.id)}
                      >
                        <span className="facet-label">{f.label}</span>
                        <span className="facet-count">{f.count}</span>
                      </button>
                    </li>
                  )
                })}
                {list.length > shown.length && (
                  <li>
                    <button type="button" className="facet-more" onClick={() => setShowAll([...showAll, g])}>
                      Show {list.length - shown.length} more
                    </button>
                  </li>
                )}
              </ul>
            )}
          </section>
        )
      })}
    </>
  )
}
