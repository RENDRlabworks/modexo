import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { SearchIcon } from './Icons'

export interface Command {
  id: string
  group: string
  label: string
  /** Extra words that should match, like a domain or a type. */
  keywords?: string
  hint?: string
  icon?: ReactNode
  run: () => void
}

interface Props {
  commands: Command[]
  onClose: () => void
}

/** Commands shown per group before typing narrows them. */
const PER_GROUP = 6

export function CommandPalette({ commands, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
    const hits = commands.filter((c) => {
      const hay = `${c.label} ${c.keywords ?? ''} ${c.group}`.toLowerCase()
      return tokens.every((t) => hay.includes(t))
    })
    if (tokens.length) return hits.slice(0, 50)
    const seen = new Map<string, number>()
    return hits.filter((c) => {
      const n = (seen.get(c.group) ?? 0) + 1
      seen.set(c.group, n)
      return n <= PER_GROUP
    })
  }, [commands, query])

  useEffect(() => setIndex(0), [query])

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const run = (c: Command | undefined) => {
    if (!c) return
    onClose()
    // Let the palette unmount first, so focus and scroll locks settle before the command runs.
    requestAnimationFrame(() => c.run())
  }

  let lastGroup = ''
  return (
    <div className="palette-layer" role="presentation">
      <div className="scrim" onClick={onClose} />
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command menu">
        <div className="palette-input">
          <SearchIcon />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search components, projects and actions"
            aria-label="Search commands"
            aria-activedescendant={results[index] ? `cmd-${results[index].id}` : undefined}
            aria-controls="palette-list"
            role="combobox"
            aria-expanded="true"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setIndex((i) => Math.min(results.length - 1, i + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setIndex((i) => Math.max(0, i - 1))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                run(results[index])
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                onClose()
              }
            }}
          />
          <kbd>esc</kbd>
        </div>
        <div className="palette-list" id="palette-list" role="listbox" ref={listRef}>
          {results.length === 0 && <p className="palette-empty">Nothing matches "{query}"</p>}
          {results.map((c, i) => {
            const head = c.group !== lastGroup ? c.group : ''
            lastGroup = c.group
            return (
              <div key={c.id}>
                {head && <div className="palette-group">{head}</div>}
                <button
                  type="button"
                  id={`cmd-${c.id}`}
                  role="option"
                  aria-selected={i === index}
                  data-active={i === index}
                  className={`palette-item${i === index ? ' is-active' : ''}`}
                  onMouseMove={() => i !== index && setIndex(i)}
                  onClick={() => run(c)}
                >
                  {c.icon && <span className="palette-icon">{c.icon}</span>}
                  <span className="palette-label">{c.label}</span>
                  {c.hint && <span className="palette-hint">{c.hint}</span>}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
