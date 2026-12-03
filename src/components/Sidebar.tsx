import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from 'react'
import type { SyncStatus } from '../sync'
import { folderOn, type FolderStatus } from '../folder'
import type { Project } from '../types'
import { filterCount, type Facet, type FilterGroup, type Filters } from './FilterGroups'
import { describeFolder, relativeTime } from './SyncButton'
import {
  CheckIcon,
  ChevronIcon,
  CloudIcon,
  CodeIcon,
  FolderIcon,
  GridIcon,
  PanelIcon,
  PlusIcon,
  SearchIcon,
  ShapesIcon,
  TagIcon,
} from './Icons'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

const GROUPS: { id: FilterGroup; label: string; one: string; Icon: ComponentType; empty: string }[] = [
  { id: 'types', label: 'Type', one: 'Type', Icon: ShapesIcon, empty: 'Give a component a type and it shows up here.' },
  { id: 'tech', label: 'Tech', one: 'Tech', Icon: CodeIcon, empty: 'Tech you add to components shows up here.' },
  { id: 'tags', label: 'Tags', one: 'Tag', Icon: TagIcon, empty: 'Tags you add to components show up here.' },
]

interface Props {
  total: number
  projects: Project[]
  projectCounts: Map<string, number>
  activeProject: string | null
  onProject: (id: string | null) => void
  onNewProject: () => void
  facets: Record<FilterGroup, Facet[]>
  filters: Filters
  onToggle: (group: FilterGroup, id: string) => void
  /** Clears one group's filters, or every filter with null. */
  onClear: (group: FilterGroup | null) => void
  onHome: () => void
  rail: boolean
  onRail: (rail: boolean) => void
  searchRef: RefObject<HTMLInputElement | null>
  sync: SyncStatus
  onSync: () => void
  folder: FolderStatus
  onFolder: () => void
  /** The settings menu, rendered as a sidebar row. */
  settings: ReactNode
}

export function Brand({ onClick }: { onClick: () => void }) {
  return (
    <a
      className="brand"
      href="./"
      onClick={(e) => {
        e.preventDefault()
        onClick()
      }}
    >
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      Modexo
    </a>
  )
}

/** Projects as a plain list, for the phone's projects sheet. */
export function ProjectList({
  projects,
  counts,
  active,
  onSelect,
}: {
  projects: Project[]
  counts: Map<string, number>
  active: string | null
  onSelect: (id: string) => void
}) {
  return (
    <ul className="nav-list">
      {projects.map((p) => (
        <li key={p.id}>
          <button
            type="button"
            className={`nav-item${p.id === active ? ' is-on' : ''}`}
            aria-current={p.id === active ? 'page' : undefined}
            onClick={() => onSelect(p.id)}
          >
            <span className="project-dot" aria-hidden="true" />
            <span className="nav-label">{p.name || 'Untitled project'}</span>
            <span className="nav-count">{counts.get(p.id) ?? 0}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** A count that rolls to its new value, up when it grows and down when it shrinks. */
function Count({ value, accent }: { value: number; accent?: boolean }) {
  const prev = useRef(value)
  const [roll, setRoll] = useState<{ from: number; to: number; key: number } | null>(null)
  useLayoutEffect(() => {
    if (prev.current === value) return
    setRoll({ from: prev.current, to: value, key: performance.now() })
    prev.current = value
  }, [value])
  const up = roll ? roll.to > roll.from : false
  return (
    <span className={`side-badge${accent ? ' is-accent' : ''}`} data-lab>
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
  label: ReactNode
  /** The tooltip name on the rail, when the label isn't plain text. */
  tip?: string
  count?: number
  accent?: boolean
  /** A small accent dot on the icon, shown on the rail. */
  dot?: boolean
  on?: boolean
  current?: boolean
  pressed?: boolean
  i: number
  onClick: () => void
  end?: ReactNode
  group?: FilterGroup
}

function Row(p: RowProps) {
  return (
    <button
      type="button"
      className={`side-row${p.on ? ' is-on' : ''}`}
      aria-current={p.current ? 'page' : undefined}
      aria-pressed={p.pressed}
      onClick={p.onClick}
      data-tip={p.tip ?? (typeof p.label === 'string' ? p.label : '')}
      data-count={p.count ?? ''}
      data-group={p.group}
      style={{ ['--i' as string]: p.i }}
    >
      <span className="side-icon" aria-hidden="true">
        {p.icon}
        {p.dot && <i className="side-dot" />}
      </span>
      <span className="side-label" data-lab>
        {p.label}
      </span>
      {p.count != null && <Count value={p.count} accent={p.accent} />}
      {p.end}
    </button>
  )
}

const Check = () => (
  <span className="side-check">
    <CheckIcon size={11} strokeWidth={2.25} />
  </span>
)

type Result = { kind: 'project' | FilterGroup; id: string; label: string; cat: string; at: number }

const SYNC_NOTE: Partial<Record<SyncStatus['state'], string>> = {
  syncing: 'Syncing',
  'signed-out': 'Sync is off',
  offline: 'Offline',
  error: 'Sync failed',
  unconfigured: 'Sync is not set up',
}

/**
 * The laptop sidebar: the mark, a search that finds filters and projects, the library and projects, and the
 * Type, Tech and Tags filters, each opening as its own level. It collapses to an icon rail with tooltips.
 */
export function Sidebar(props: Props) {
  const { projects, projectCounts, activeProject, facets, filters, rail, onRail } = props
  const [level, setLevel] = useState<FilterGroup | null>(null)
  const lastLevel = useRef<FilterGroup>('types')
  if (level) lastLevel.current = level
  const shown = level ?? lastLevel.current
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const asideRef = useRef<HTMLElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const resultsRef = useRef<HTMLDivElement>(null)

  const needle = q.trim().toLowerCase()
  const searching = needle !== ''
  const results = useMemo<Result[]>(() => {
    if (!needle) return []
    const all: Omit<Result, 'at'>[] = [
      ...projects.map((p) => ({ kind: 'project' as const, id: p.id, label: p.name || 'Untitled project', cat: 'Project' })),
      ...GROUPS.flatMap((g) => facets[g.id].map((f) => ({ kind: g.id, id: f.id, label: f.label, cat: g.one }))),
    ]
    return all
      .map((r) => ({ ...r, at: r.label.toLowerCase().indexOf(needle) }))
      .filter((r) => r.at >= 0)
      .sort((a, b) => Number(a.at > 0) - Number(b.at > 0) || a.label.length - b.label.length)
      .slice(0, 40)
  }, [needle, projects, facets])
  const selIdx = Math.min(sel, Math.max(0, results.length - 1))

  // Collapsing closes the open level and the search.
  useEffect(() => {
    if (!rail) return
    setLevel(null)
    setQ('')
  }, [rail])

  // Keep keyboard focus with the level that is showing.
  const focusInside = () => !!asideRef.current?.contains(document.activeElement)
  const prevLevel = useRef(level)
  useEffect(() => {
    const was = prevLevel.current
    prevLevel.current = level
    if (was === level || !focusInside()) return
    if (level) backRef.current?.focus({ preventScroll: true })
    else if (was) asideRef.current?.querySelector<HTMLElement>(`[data-group="${was}"]`)?.focus({ preventScroll: true })
  }, [level])

  useEffect(() => {
    resultsRef.current
      ?.querySelector<HTMLElement>('.side-row.is-on')
      ?.scrollIntoView({ block: 'nearest' })
  }, [selIdx, results])

  const activate = (r: Result | undefined) => {
    if (!r) return
    if (r.kind === 'project') {
      props.onProject(r.id)
      setQ('')
      props.searchRef.current?.blur()
      return
    }
    props.onToggle(r.kind, r.id)
    setQ('')
  }

  // The hover pill glides to the row under the pointer; on the rail, a tooltip names the row after a short dwell.
  const tipTimer = useRef(0)
  const tipRow = useRef<HTMLElement | null>(null)
  const hideTip = () => {
    clearTimeout(tipTimer.current)
    tipRow.current = null
    tipRef.current?.classList.remove('is-on')
  }
  const hoverTo = (row: HTMLElement | null) => {
    const aside = asideRef.current
    if (!aside) return
    const box = row?.closest<HTMLElement>('[data-hover-box]') ?? null
    for (const pill of aside.querySelectorAll<HTMLElement>('.side-hover')) {
      if (!row || pill.parentElement !== box) {
        pill.style.opacity = '0'
        delete pill.dataset.shown
        continue
      }
      const top = row.getBoundingClientRect().top - box!.getBoundingClientRect().top + box!.scrollTop
      const fresh = !pill.dataset.shown
      if (fresh) pill.style.transition = 'none'
      pill.style.transform = `translateY(${top}px)`
      pill.style.height = `${row.offsetHeight}px`
      if (fresh) {
        void pill.offsetWidth
        pill.style.transition = ''
      }
      pill.dataset.shown = '1'
      pill.style.opacity = row.classList.contains('is-on') ? '0' : '1'
    }
    if (!rail || row !== tipRow.current) {
      hideTip()
      if (rail && row?.dataset.tip) {
        tipRow.current = row
        tipTimer.current = window.setTimeout(() => {
          const tip = tipRef.current
          if (!tip) return
          const r = row.getBoundingClientRect()
          tip.querySelector('b')!.textContent = row.dataset.tip ?? ''
          tip.querySelector('span')!.textContent = row.dataset.count ?? ''
          tip.style.top = `${r.top + r.height / 2}px`
          tip.classList.add('is-on')
        }, 180)
      }
    }
  }
  useEffect(() => hideTip, [])
  useEffect(() => {
    if (!rail) hideTip()
  }, [rail])

  let i = 0
  const activeTotal = filterCount(filters)
  const group = GROUPS.find((g) => g.id === shown)!
  const groupFacets = facets[shown]
  const syncOn = ['synced', 'syncing', 'offline', 'error'].includes(props.sync.state)
  // The library folder, when there is one, is what the footer shows: it is where the library lives.
  const inFolder = folderOn(props.folder)
  const idTitle = inFolder ? props.folder.name : syncOn ? 'Synced library' : 'This device'
  const idState = inFolder ? props.folder.state : props.sync.state
  const syncClickable = inFolder || !['checking', 'unavailable'].includes(props.sync.state)
  const syncNote = inFolder
    ? describeFolder(props.folder)
    : props.sync.state === 'synced'
      ? `Synced ${relativeTime(props.sync.lastSync)}`
      : (SYNC_NOTE[props.sync.state] ?? 'Stored on this device')

  return (
    <aside
      ref={asideRef}
      className={`sidebar${rail ? ' is-rail' : ''}`}
      aria-label="Library navigation"
      onPointerMove={(e) => hoverTo((e.target as Element).closest<HTMLElement>('.side-row, .side-id'))}
      onPointerLeave={() => hoverTo(null)}
    >
      <div className="side-head">
        <a
          className="side-brand"
          href="./"
          onClick={(e) => {
            e.preventDefault()
            props.onHome()
          }}
        >
          <span className="side-mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="side-name" data-lab>
            Modexo
          </span>
        </a>
      </div>

      <label className={`side-search${searching ? ' has-query' : ''}`}>
        <SearchIcon size={16} />
        <input
          ref={props.searchRef}
          type="text"
          placeholder="Find a filter or project"
          aria-label="Find a filter or project"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setSel(0)
          }}
          onFocus={() => rail && onRail(false)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const d = e.key === 'ArrowDown' ? 1 : -1
              setSel(Math.max(0, Math.min(results.length - 1, selIdx + d)))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              activate(results[selIdx])
            } else if (e.key === 'Escape') {
              e.stopPropagation()
              if (q) setQ('')
              else e.currentTarget.blur()
            }
          }}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          tabIndex={rail ? -1 : 0}
        />
        <kbd className="side-kbd" data-lab aria-hidden="true">
          F
        </kbd>
      </label>

      <nav className="side-body">
        {/* Level one: the library, projects and the filter groups */}
        <div
          className={`side-layer${level ? ' is-left' : ''}${searching ? ' is-faded' : ''}`}
          data-hover-box
          inert={!!level || searching}
        >
          <div className="side-hover" />
          <Row
            i={i++}
            icon={<GridIcon />}
            label="All components"
            count={props.total}
            on={!activeProject}
            current={!activeProject}
            onClick={() => props.onProject(null)}
          />

          <div className="side-sec" style={{ ['--i' as string]: i++ }}>
            <span data-lab>Projects</span>
            <button type="button" className="side-sec-btn" aria-label="New project" onClick={props.onNewProject} data-lab>
              <PlusIcon size={14} />
            </button>
          </div>
          {projects.map((p) => (
            <Row
              key={p.id}
              i={i++}
              icon={<FolderIcon />}
              label={p.name || 'Untitled project'}
              count={projectCounts.get(p.id) ?? 0}
              on={p.id === activeProject}
              current={p.id === activeProject}
              onClick={() => props.onProject(p.id)}
            />
          ))}
          {!projects.length && (
            <Row i={i++} icon={<PlusIcon />} label="New project" onClick={props.onNewProject} />
          )}

          <div className="side-sec" style={{ ['--i' as string]: i++ }}>
            <span data-lab>Filters</span>
            {activeTotal > 0 && (
              <button type="button" className="side-sec-link" onClick={() => props.onClear(null)} data-lab>
                Clear {activeTotal}
              </button>
            )}
          </div>
          {GROUPS.map((g) => {
            const on = filters[g.id].length
            return (
              <Row
                key={g.id}
                i={i++}
                group={g.id}
                icon={<g.Icon />}
                label={g.label}
                count={on || facets[g.id].length}
                accent={on > 0}
                dot={on > 0}
                onClick={() => {
                  if (rail) onRail(false)
                  setLevel(g.id)
                }}
              />
            )
          })}
        </div>

        {/* Level two: one filter group */}
        <div
          className={`side-layer${level ? '' : ' is-right'}${searching ? ' is-faded' : ''}`}
          data-hover-box
          inert={!level || searching}
        >
          <div className="side-hover" />
          <div className="side-l2-head">
            <button
              ref={backRef}
              type="button"
              className="side-back"
              aria-label="Back to the menu"
              onClick={() => setLevel(null)}
            >
              <ChevronIcon style={{ transform: 'rotate(180deg)' }} />
            </button>
            <b>{group.label}</b>
            {filters[shown].length > 0 && (
              <button type="button" className="side-sec-link" onClick={() => props.onClear(shown)}>
                Clear {filters[shown].length}
              </button>
            )}
          </div>
          {groupFacets.map((f, n) => {
            const on = filters[shown].includes(f.id)
            return (
              <Row
                key={f.id}
                i={n}
                icon={<Check />}
                label={f.label}
                count={f.count}
                on={on}
                pressed={on}
                onClick={() => props.onToggle(shown, f.id)}
              />
            )
          })}
          {!groupFacets.length && <p className="side-empty">{group.empty}</p>}
        </div>

        {/* Search results */}
        <div
          ref={resultsRef}
          className={`side-layer side-results${searching ? ' is-in' : ''}`}
          data-hover-box
          inert={!searching}
          aria-live="polite"
        >
          <div className="side-hover" />
          <div className="side-cap">
            {results.length ? `${results.length} result${results.length === 1 ? '' : 's'}` : 'No matches'}
          </div>
          {results.map((r, n) => {
            const checked = r.kind !== 'project' && filters[r.kind].includes(r.id)
            const end = r.at + needle.length
            return (
              <Row
                key={`${r.kind}:${r.id}`}
                i={n}
                icon={r.kind === 'project' ? <FolderIcon /> : <Check />}
                tip={r.label}
                label={
                  <>
                    {r.label.slice(0, r.at)}
                    <mark className="side-hi">{r.label.slice(r.at, end)}</mark>
                    {r.label.slice(end)}
                  </>
                }
                on={n === selIdx}
                pressed={r.kind === 'project' ? undefined : checked}
                onClick={() => activate(r)}
                end={
                  <span className={`side-cat${checked ? ' is-checked' : ''}`} data-lab>
                    {r.cat}
                  </span>
                }
              />
            )
          })}
        </div>
      </nav>

      <div className="side-foot" data-hover-box>
        <div className="side-hover" />
        {props.settings}
        <Row
          i={0}
          icon={<PanelIcon />}
          label={rail ? 'Expand' : 'Collapse'}
          tip="Expand"
          onClick={() => onRail(!rail)}
          end={
            <span className="side-key" data-lab>
              {isMac ? '⌘ \\' : 'Ctrl \\'}
            </span>
          }
        />
        <button
          type="button"
          className="side-id"
          onClick={inFolder ? props.onFolder : props.onSync}
          disabled={!syncClickable}
          data-tip={idTitle}
          data-count=""
          title={syncNote}
        >
          <span className="side-avatar" aria-hidden="true">
            {inFolder ? <FolderIcon /> : <CloudIcon />}
            <i className={`side-presence is-${idState}`} />
          </span>
          <span className="side-id-text" data-lab>
            <b>{idTitle}</b>
            <small>{syncNote}</small>
          </span>
        </button>
      </div>

      <div className="side-tip" ref={tipRef} aria-hidden="true">
        <b />
        <span />
      </div>
    </aside>
  )
}
