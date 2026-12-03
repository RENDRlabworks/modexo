import type { Backup } from '../protection'
import { relativeTime } from './SyncButton'
import { CloudIcon, DownloadIcon, ShieldIcon, XIcon } from './Icons'

interface Props {
  count: number
  backup: Backup | null
  /** Sync is available on this deployment but not turned on. */
  canSync: boolean
  onExport: () => void
  onSync: () => void
  onDismiss: () => void
}

/** Suggests a backup or sync for a library that lives only in this browser. */
export function BackupNudge({ count, backup, canSync, onExport, onSync, onDismiss }: Props) {
  const added = backup ? count - backup.count : 0
  const body = backup
    ? `Your last backup is from ${relativeTime(backup.at)}${added > 0 ? ` and you have added ${added} since` : ''}. ` +
      'Browsers can clear site data when space runs low.'
    : `Your ${count} components are stored only in this browser, which can clear its data when space runs low.`
  return (
    <section className="nudge" aria-label="Back up your library">
      <span className="nudge-icon" aria-hidden="true">
        <ShieldIcon size={18} />
      </span>
      <div className="nudge-text">
        <h2>{backup ? 'Time for a fresh backup' : 'Keep a copy of your library'}</h2>
        <p>
          {body} {canSync ? 'Export a backup file or turn on sync to keep them safe.' : 'Export a backup file to keep them safe.'}
        </p>
        <div className="nudge-actions">
          <button type="button" className="btn btn-sm btn-accent" onClick={onExport}>
            <DownloadIcon /> Export backup
          </button>
          {canSync && (
            <button type="button" className="btn btn-sm" onClick={onSync}>
              <CloudIcon /> Turn on sync
            </button>
          )}
          <button type="button" className="btn btn-sm btn-invisible" onClick={onDismiss}>
            Not now
          </button>
        </div>
      </div>
      <button type="button" className="btn btn-icon btn-sm btn-invisible nudge-close" aria-label="Dismiss" onClick={onDismiss}>
        <XIcon />
      </button>
    </section>
  )
}
