import type { Facet, FilterGroup } from './FilterGroups'

interface Props {
  facets: Record<FilterGroup, Facet[]>
  /** Puts the example into the search field. */
  onPick: (text: string) => void
}

/** Shown under an empty search field: what the field can do, with examples from this library. */
export function SearchTips({ facets, onPick }: Props) {
  const first = (g: FilterGroup, fallback: string) => facets[g][0]?.id ?? fallback
  const tag = first('tags', 'dark')
  const rows = [
    { q: `type:${first('types', 'hero')}`, what: 'Component type' },
    { q: `tech:${first('tech', 'gsap')}`, what: 'Tech' },
    { q: `#${tag}`, what: 'Tag' },
    { q: 'from:', what: 'Source site' },
    { q: 'code:', what: 'Only inside code files' },
    { q: 'prompt:', what: 'Only inside prompts' },
    { q: 'has:clip', what: 'Has a clip, code, prompts or reference' },
    { q: '-', what: 'Leave out a word, like -marquee' },
  ]
  return (
    <div className="search-tips" role="note" aria-label="Search tips">
      <p className="search-tips-head">Searches names, tags, sources, code and prompts. Narrow it with:</p>
      <ul>
        {rows.map((r) => (
          <li key={r.what}>
            <button
              type="button"
              tabIndex={-1}
              // Keep focus in the field so the tips stay open and typing carries on.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => onPick(r.q)}
            >
              <code>{r.q}</code>
              <span>{r.what}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
