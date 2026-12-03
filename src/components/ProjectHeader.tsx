import { useState } from 'react'
import type { Project } from '../types'
import { domainOf } from '../media'
import { ArrowLeftIcon, CodeIcon, DownloadIcon, ExternalIcon, PencilIcon, SparkleIcon } from './Icons'

interface Props {
  project: Project
  count: number
  onBack: () => void
  onEdit: () => void
  onExport: () => void
  /** Copies the whole project for AI as one Markdown document. */
  onCopy: () => void
  /** Saves the project as a folder for AI tools. */
  onDownload: () => Promise<void>
}

export function ProjectHeader({ project, count, onBack, onEdit, onExport, onCopy, onDownload }: Props) {
  const [busy, setBusy] = useState(false)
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
          <button type="button" className="btn btn-sm btn-accent" disabled={!count} onClick={onCopy}>
            <SparkleIcon /> Copy for AI
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!count || busy}
            title="A folder with a README, every screenshot and all the code"
            onClick={async () => {
              setBusy(true)
              try {
                await onDownload()
              } finally {
                setBusy(false)
              }
            }}
          >
            <CodeIcon /> {busy ? 'Packing' : 'Download for AI'}
          </button>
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
