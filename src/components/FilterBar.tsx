interface Props {
  tags: { tag: string; count: number }[]
  active: string[]
  onToggle: (tag: string) => void
  onClear: () => void
}

export function FilterBar({ tags, active, onToggle, onClear }: Props) {
  if (!tags.length) return null
  return (
    <div className="filter-bar" role="group" aria-label="Filter by tag">
      <div className="chips">
        {tags.map(({ tag, count }) => {
          const on = active.includes(tag)
          return (
            <button
              key={tag}
              type="button"
              className={`chip${on ? ' is-active' : ''}`}
              aria-pressed={on}
              onClick={() => onToggle(tag)}
            >
              {tag}
              <span className="chip-count">{count}</span>
            </button>
          )
        })}
      </div>
      {active.length > 0 && (
        <button type="button" className="btn btn-sm btn-invisible clear-btn" onClick={onClear}>
          Clear
        </button>
      )}
    </div>
  )
}
