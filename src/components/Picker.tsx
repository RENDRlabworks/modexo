import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Category } from '../types'
import { CATEGORY_MAX, STARTERS, cleanCategory, matching } from '../categories'
import { Cover } from './Cover'
import { CheckIcon, PlusIcon, SearchIcon, XIcon } from './Icons'

export interface Option {
  value: string
  label: string
  icon?: ReactNode
  count?: number
  on?: boolean
}

interface Props {
  /** What it opens from. The list sits next to it on a computer, and focus goes back to it. */
  anchor: HTMLElement
  title: string
  placeholder: string
  options: Option[]
  /** Offered under the rest, always or only once something is typed: names worth starting from. */
  ideas?: { list: Option[]; always: boolean }
  onPick: (value: string) => void
  /** The settled name for typed text that isn't in the list yet, or '' when it is. */
  toCreate: (text: string) => string
  onCreate: (name: string) => void
  /** Takes the current choice away. */
  clear?: { label: string; run: () => void }
  onClose: () => void
}

type Row = Option & { kind: 'option' | 'idea' | 'create' | 'clear' }

const GAP = 6
const EDGE = 12
const TALLEST = 372

const isPhone = () => matchMedia('(max-width: 767px)').matches

/**
 * A short list to find something in or add it to: a popover next to what opened it, or a sheet from the bottom on
 * a phone. Typing filters, the arrow keys move, Enter picks.
 */
export function Picker({ anchor, title, placeholder, options, ideas, onPick, toCreate, onCreate, clear, onClose }: Props) {
  const [text, setText] = useState('')
  /** The row the keys are on: the current choice to begin with, or none. */
  const [at, setAt] = useState(() => options.findIndex((o) => o.on))
  // See-through until it is placed, not hidden: a hidden field can't take the focus.
  const [place, setPlace] = useState<CSSProperties>({ opacity: 0 })
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()

  const needle = text.trim().toLowerCase()
  const name = needle ? toCreate(text) : ''
  const rows: Row[] = [
    ...matching(options, needle).map((o) => ({ ...o, kind: 'option' as const })),
    ...matching(ideas && (needle || ideas.always) ? ideas.list : [], needle).map((o) => ({ ...o, kind: 'idea' as const })),
    ...(name ? [{ kind: 'create' as const, value: name, label: name }] : []),
    ...(clear && !needle ? [{ kind: 'clear' as const, value: '', label: clear.label }] : []),
  ]
  const active = Math.min(at, rows.length - 1)

  useLayoutEffect(() => {
    if (isPhone()) {
      setPlace({})
      return
    }
    const r = anchor.getBoundingClientRect()
    const w = box.current!.offsetWidth
    // In line with the left of what opened it, or with its right where that would run off the page.
    const fits = r.left + w <= innerWidth - EDGE
    const left = Math.max(EDGE, fits ? r.left : Math.min(r.right, innerWidth - EDGE) - w)
    const side = fits ? 'left' : 'right'
    const below = innerHeight - r.bottom - GAP - EDGE
    const above = r.top - GAP - EDGE
    const h = Math.min(TALLEST, box.current!.offsetHeight)
    setPlace(
      below >= h || below >= above
        ? { left, top: r.bottom + GAP, maxHeight: Math.min(TALLEST, below), transformOrigin: `top ${side}` }
        : { left, bottom: innerHeight - r.top + GAP, maxHeight: Math.min(TALLEST, above), transformOrigin: `bottom ${side}` },
    )
  }, [anchor])

  useEffect(() => {
    // On a touch screen the list shows first: focusing the field would cover half of it with a keyboard.
    if (matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true })
    else box.current?.focus({ preventScroll: true })
    return () => anchor.focus({ preventScroll: true })
  }, [anchor])

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const choose = (row: Row | undefined) => {
    if (!row) return
    onClose()
    if (row.kind === 'create') onCreate(row.value)
    else if (row.kind === 'clear') clear!.run()
    else onPick(row.value)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const to = e.key === 'ArrowDown' ? active + 1 : active < 1 ? rows.length - 1 : active - 1
      setAt(to < rows.length ? to : 0)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(rows[active])
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      onClose()
    }
    // Whatever is underneath has its own Escape and Enter.
    e.stopPropagation()
  }

  const firstIdea = rows.findIndex((r) => r.kind === 'idea')
  return createPortal(
    <div className="picker-layer">
      <div className="picker-scrim" onPointerDown={onClose} />
      <div
        ref={box}
        className="picker"
        style={place}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-own-escape
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className="picker-head">
          <h2>{title}</h2>
          <button type="button" className="btn btn-icon btn-invisible" aria-label="Close" onClick={onClose}>
            <XIcon />
          </button>
        </div>
        <div className="picker-find">
          <SearchIcon />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={id}
            aria-activedescendant={rows[active] ? `${id}-${active}` : undefined}
            aria-label={placeholder}
            placeholder={placeholder}
            maxLength={CATEGORY_MAX}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setAt(0)
            }}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
          />
        </div>
        <div className="picker-list" role="listbox" id={id} aria-label={title} ref={list}>
          {rows.map((r, i) => (
            <div key={`${r.kind}:${r.value}`} role="presentation">
              {i === firstIdea && options.length > 0 && (
                <div className="picker-cap" role="presentation">
                  Suggestions
                </div>
              )}
              <div
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                className={`picker-row is-${r.kind}${i === active ? ' is-active' : ''}`}
                onPointerMove={() => i !== active && setAt(i)}
                onClick={() => choose(r)}
              >
                <span className="picker-icon" aria-hidden="true">
                  {r.kind === 'create' ? <PlusIcon /> : r.kind === 'clear' ? <XIcon /> : r.icon}
                </span>
                <span className="picker-label">{r.kind === 'create' ? <>Create “{r.label}”</> : r.label}</span>
                {r.on ? (
                  <CheckIcon className="picker-check" aria-label="Current" />
                ) : (
                  r.count != null && <span className="picker-count">{r.count}</span>
                )}
              </div>
            </div>
          ))}
          {!rows.length && <p className="picker-empty">{needle ? 'Nothing by that name.' : 'Type a name to add one.'}</p>}
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** With this many categories of their own, someone has settled on a set, so the starters only show when typed for. */
const SETTLED = 8

interface CategoryPickerProps {
  anchor: HTMLElement
  categories: Category[]
  value: string
  onPick: (category: string) => void
  onClose: () => void
}

/** Files something under a category: one in use, a suggestion, or a new name typed on the spot. */
export function CategoryPicker({ anchor, categories, value, onPick, onClose }: CategoryPickerProps) {
  const known = useMemo(() => categories.map((c) => c.name), [categories])
  const options = useMemo<Option[]>(
    () =>
      categories.map((c) => ({
        value: c.name,
        label: c.name,
        icon: <Cover entry={c.cover} />,
        count: c.count,
        on: c.name === value,
      })),
    [categories, value],
  )
  const ideas = useMemo(
    () => ({
      always: known.length < SETTLED,
      list: STARTERS.filter((s) => !known.includes(s.name)).map((s) => ({
        value: s.name,
        label: s.name,
        icon: <Cover entry={null} />,
      })),
    }),
    [known],
  )
  const toCreate = (text: string) => {
    const name = cleanCategory(text, known)
    return known.includes(name) || STARTERS.some((s) => s.name === name) ? '' : name
  }
  return (
    <Picker
      anchor={anchor}
      title="Category"
      placeholder="Find or create a category"
      options={options}
      ideas={ideas}
      toCreate={toCreate}
      onPick={onPick}
      onCreate={onPick}
      clear={value ? { label: 'No category', run: () => onPick('') } : undefined}
      onClose={onClose}
    />
  )
}
