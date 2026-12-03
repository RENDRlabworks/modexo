import type { ReactNode } from 'react'
import type { Project } from '../types'
import { FilterGroups, filterCount, type Facet, type FilterGroup, type Filters } from './FilterGroups'
import { GridIcon, PlusIcon } from './Icons'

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
  onClearFilters: () => void
  onHome: () => void
  footer: ReactNode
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

export function Sidebar(props: Props) {
  const { total, projects, projectCounts, activeProject, onProject, onNewProject, facets, filters, onToggle } = props
  const active = filterCount(filters)
  return (
    <aside className="sidebar" aria-label="Library navigation">
      <div className="sidebar-top">
        <Brand onClick={props.onHome} />
      </div>
      <nav className="sidebar-scroll">
        <ul className="nav-list">
          <li>
            <button
              type="button"
              className={`nav-item${!activeProject ? ' is-on' : ''}`}
              aria-current={!activeProject ? 'page' : undefined}
              onClick={() => onProject(null)}
            >
              <GridIcon />
              <span className="nav-label">All components</span>
              <span className="nav-count">{total}</span>
            </button>
          </li>
        </ul>

        <div className="nav-section">
          <div className="nav-section-head">
            <span>Projects</span>
            <button type="button" className="btn btn-icon btn-sm btn-invisible" aria-label="New project" onClick={onNewProject}>
              <PlusIcon />
            </button>
          </div>
          {projects.length ? (
            <ProjectList projects={projects} counts={projectCounts} active={activeProject} onSelect={onProject} />
          ) : (
            <button type="button" className="nav-empty" onClick={onNewProject}>
              Group the components you use for a client or product
            </button>
          )}
        </div>

        <div className="nav-section">
          <div className="nav-section-head">
            <span>Filters</span>
            {active > 0 && (
              <button type="button" className="link-btn" onClick={props.onClearFilters}>
                Clear {active}
              </button>
            )}
          </div>
          <FilterGroups facets={facets} filters={filters} onToggle={onToggle} />
          {!facets.types.length && !facets.tech.length && !facets.tags.length && (
            <p className="nav-hint">Type, tech and tags you add show up here as filters.</p>
          )}
        </div>
      </nav>
      <div className="sidebar-foot">{props.footer}</div>
    </aside>
  )
}
