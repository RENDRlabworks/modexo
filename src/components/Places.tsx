import { useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import type { Category, Project } from '../types'
import { CATEGORY_MAX } from '../categories'
import { ALL, viewKey, type View } from '../view'
import { CARD_DRAG } from './Card'
import { Cover } from './Cover'
import { FolderIcon, GridIcon, PlusIcon } from './Icons'

/** A count that rolls to its new value, up when it grows and down when it shrinks. */
function Count({ value }: { value: number }) {
  const prev = useRef(value)
  const [roll, setRoll] = useState<{ from: number; to: number; key: number } | null>(null)
  useLayoutEffect(() => {
    if (prev.current === value) return
    setRoll({ from: prev.current, to: value, key: performance.now() })
    prev.current = value
  }, [value])
  const up = roll ? roll.to > roll.from : false
  return (
    <span className="side-badge" data-lab>
      {roll ? (
        <span key={roll.key} className={`side-roll ${up ? 'is-up' : 'is-down'}`} onAnimationEnd={() => setRoll(null)}>
          <span>{up ? roll.from : roll.to}</span>
          <span>{up ? roll.to : roll.from}</span>
        </span>
      ) : (
        value
      )}
    </span>
  )
}

interface RowProps {
  icon: ReactNode
  label: string
  /** The tooltip on the rail, when it isn't the label. */
  tip?: string
  count?: number
  on?: boolean
  /** Its place in the list, for the staggered fade when the sidebar opens. */
  i: number
  onClick: () => void
  /** Takes a component dropped on it. */
  onCard?: (id: string) => void
  end?: ReactNode
}

export function Row(p: RowProps) {
  const [over, setOver] = useState(false)
  const carriesCard = (e: DragEvent) => e.dataTransfer.types.includes(CARD_DRAG)
  const drop = p.onCard && {
    onDragOver: (e: DragEvent) => {
      if (!carriesCard(e)) return
      e.preventDefault()
      setOver(true)
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      setOver(false)
      if (!carriesCard(e)) return
      e.preventDefault()
      p.onCard!(e.dataTransfer.getData(CARD_DRAG))
    },
  }
  return (
    <button
      type="button"
      className={`side-row${p.on ? ' is-on' : ''}${p.onCard ? ' takes-card' : ''}${over ? ' is-over' : ''}`}
      aria-current={p.on ? 'page' : undefined}
      onClick={p.onClick}
      data-tip={p.tip ?? p.label}
      data-count={p.count ?? ''}
      style={{ ['--i' as string]: p.i }}
      {...drop}
    >
      <span className="side-icon" aria-hidden="true">
        {p.icon}
      </span>
      <span className="side-label" data-lab>
        {p.label}
      </span>
      {p.count != null && <Count value={p.count} />}
      {p.end}
    </button>
  )
}

/** A row to type a new category into. Enter makes and opens it, leaving the field makes it, Escape drops it. */
function NewCategory({ onDone }: { onDone: (name: string, open: boolean) => void }) {
  const done = useRef(false)
  const finish = (name: string, open: boolean) => {
    if (done.current) return
    done.current = true
    onDone(name, open)
  }
  return (
    <div className="side-row is-naming" data-own-escape>
      <span className="side-icon" aria-hidden="true">
        <Cover entry={null} />
      </span>
      <input
        className="side-input"
        aria-label="Name of the new category"
        placeholder="Name"
        maxLength={CATEGORY_MAX}
        autoFocus
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        onKeyDown={(e) => {
          if (e.key === 'Enter') finish(e.currentTarget.value, true)
          else if (e.key === 'Escape') finish('', false)
          else return
          // The focus moves on from here, and the same key press must not land on what gets it.
          e.preventDefault()
          e.stopPropagation()
        }}
        onBlur={(e) => finish(e.currentTarget.value, false)}
      />
    </div>
  )
}

export interface PlacesProps {
  total: number
  /** How many components have no category. */
  loose: number
  categories: Category[]
  projects: Project[]
  projectCounts: Map<string, number>
  /** The view that is open, or null while search results are showing. */
  view: View | null
  onView: (v: View) => void
  onNewCategory: (name: string, open: boolean) => void
  onNewProject: () => void
  /** Files a dropped component under a category or adds it to a project. */
  onCard?: (id: string, to: View) => void
}

/** Everywhere in the library: all of it, the categories, and the projects once there are any. */
export function Places(p: PlacesProps) {
  const [naming, setNaming] = useState(false)
  const open = p.view && viewKey(p.view)
  let i = 0
  const place = (v: View, icon: ReactNode, label: string, count: number, takesCard = true) => (
    <Row
      key={viewKey(v)}
      i={i++}
      icon={icon}
      label={label}
      count={count}
      on={viewKey(v) === open}
      onClick={() => p.onView(v)}
      onCard={takesCard && p.onCard ? (id) => p.onCard!(id, v) : undefined}
    />
  )
  const head = (label: string, add: string, onAdd: () => void) => (
    <div className="side-sec" style={{ ['--i' as string]: i++ }}>
      <span data-lab>{label}</span>
      <button type="button" className="side-sec-btn" aria-label={add} title={add} onClick={onAdd} data-lab>
        <PlusIcon size={14} />
      </button>
    </div>
  )
  return (
    <>
      {place(ALL, <GridIcon />, 'All components', p.total, false)}
      {(p.loose > 0 || open === 'none') && place({ kind: 'none' }, <Cover entry={null} />, 'Uncategorized', p.loose)}

      {head('Categories', 'New category', () => setNaming(true))}
      {naming && (
        <NewCategory
          onDone={(name, open) => {
            setNaming(false)
            if (name.trim()) p.onNewCategory(name, open)
          }}
        />
      )}
      {p.categories.map((c) => place({ kind: 'category', name: c.name }, <Cover entry={c.cover} />, c.name, c.count))}
      {!p.categories.length && !naming && (
        <Row i={i++} icon={<PlusIcon />} label="New category" onClick={() => setNaming(true)} />
      )}

      {p.projects.length > 0 && head('Projects', 'New project', p.onNewProject)}
      {p.projects.map((x) =>
        place({ kind: 'project', id: x.id }, <FolderIcon />, x.name || 'Untitled project', p.projectCounts.get(x.id) ?? 0),
      )}
    </>
  )
}
