import type { Project } from '../types'
import { domainOf } from '../media'
import { DownloadIcon, ExternalIcon, PencilIcon, PlusIcon } from './Icons'

interface Props {
  projects: Project[]
  /** Entries in each project that still exist in the library. */
  counts: Map<string, number>
  active: string | null
  onSelect: (id: string | null) => void
  onNew: () => void
  onEdit: (id: string) => void
  onExport: (id: string) => void
}

export function ProjectBar({ projects, counts, active, onSelect, onNew, onEdit, onExport }: Props) {
  const current = projects.find((p) => p.id === active)
  return (
    <>
      <div className="project-bar" role="group" aria-label="Projects">
        <div className="chips">
          <button
            type="button"
            className={`chip${!active ? ' is-active' : ''}`}
            aria-pressed={!active}
            onClick={() => onSelect(null)}
          >
            All components
          </button>
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`chip${p.id === active ? ' is-active' : ''}`}
              aria-pressed={p.id === active}
              onClick={() => onSelect(p.id === active ? null : p.id)}
            >
              {p.name || 'Untitled project'}
              <span className="chip-count">{counts.get(p.id) ?? 0}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-sm btn-invisible" onClick={onNew}>
          <PlusIcon /> New project
        </button>
      </div>
      {current && (
        <div className="project-head">
          <div className="project-head-text">
            <h2>{current.name || 'Untitled project'}</h2>
            {current.link && (
              <a className="project-head-link" href={current.link} target="_blank" rel="noopener noreferrer">
                <ExternalIcon /> {domainOf(current.link)}
              </a>
            )}
            {current.notes && <p className="project-head-notes">{current.notes}</p>}
          </div>
          <div className="project-head-actions">
            <button type="button" className="btn btn-sm" onClick={() => onEdit(current.id)}>
              <PencilIcon /> Edit
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!(counts.get(current.id) ?? 0)}
              onClick={() => onExport(current.id)}
            >
              <DownloadIcon /> Export
            </button>
          </div>
        </div>
      )}
    </>
  )
}
