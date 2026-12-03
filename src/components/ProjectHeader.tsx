import type { Project } from '../types'
import { domainOf } from '../media'
import { ArrowLeftIcon, DownloadIcon, ExternalIcon, PencilIcon } from './Icons'

interface Props {
  project: Project
  count: number
  onBack: () => void
  onEdit: () => void
  onExport: () => void
}

export function ProjectHeader({ project, count, onBack, onEdit, onExport }: Props) {
  return (
    <header className="project-head">
      <button type="button" className="btn btn-sm btn-invisible project-back" onClick={onBack}>
        <ArrowLeftIcon /> All components
      </button>
      <div className="project-head-row">
        <div className="project-head-text">
          <p className="eyebrow">Project · {count} {count === 1 ? 'component' : 'components'}</p>
          <h1>{project.name || 'Untitled project'}</h1>
          {project.link && (
            <a className="project-head-link" href={project.link} target="_blank" rel="noopener noreferrer">
              <ExternalIcon /> {domainOf(project.link)}
            </a>
          )}
          {project.notes && <p className="project-head-notes">{project.notes}</p>}
        </div>
        <div className="project-head-actions">
          <button type="button" className="btn btn-sm" onClick={onEdit}>
            <PencilIcon /> Edit
          </button>
          <button type="button" className="btn btn-sm" disabled={!count} onClick={onExport}>
            <DownloadIcon /> Export
          </button>
        </div>
      </div>
    </header>
  )
}
