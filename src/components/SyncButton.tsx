import type { SyncStatus } from '../sync'
import type { FolderStatus } from '../folder'
import { CloudAlertIcon, CloudCheckIcon, CloudIcon, CloudOffIcon, SyncIcon } from './Icons'

export function relativeTime(t: number) {
  if (!t) return 'never'
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(t)
}

export function describeSync(s: SyncStatus): string {
  switch (s.state) {
    case 'syncing':
      return s.total ? `Syncing ${Math.min(s.done + 1, s.total)} of ${s.total}` : 'Syncing'
    case 'synced':
      return `Synced ${relativeTime(s.lastSync)}`
    case 'signed-out':
      return 'Sign in to sync across devices'
    case 'offline':
      return 'Offline. Changes will sync when you are back online'
    case 'error':
      return s.message ? `Sync failed: ${s.message}` : 'Sync failed'
    case 'unconfigured':
      return 'Sync is not set up on the server yet'
    default:
      return ''
  }
}

export function describeFolder(s: FolderStatus): string {
  switch (s.state) {
    case 'syncing':
      return s.total ? `Saving ${Math.min(s.done + 1, s.total)} of ${s.total}` : 'Checking the folder'
    case 'synced':
      return s.lastSync ? `Saved ${relativeTime(s.lastSync)}` : 'Saved'
    case 'needs-permission':
      return 'Allow access to keep saving'
    case 'error':
      return s.message || 'Could not save to the folder'
    default:
      return ''
  }
}

const SHORT: Partial<Record<SyncStatus['state'], string>> = {
  syncing: 'Syncing',
  synced: 'Synced',
  'signed-out': 'Turn on sync',
  offline: 'Offline',
  error: 'Sync failed',
  unconfigured: 'Sync not set up',
}

export function SyncButton({ status, onClick, labeled }: { status: SyncStatus; onClick: () => void; labeled?: boolean }) {
  if (status.state === 'checking' || status.state === 'unavailable') return null
  const Icon =
    status.state === 'syncing'
      ? SyncIcon
      : status.state === 'synced'
        ? CloudCheckIcon
        : status.state === 'signed-out'
          ? CloudIcon
          : status.state === 'error'
            ? CloudAlertIcon
            : CloudOffIcon
  const label = describeSync(status)
  return (
    <button
      type="button"
      className={`btn ${labeled ? 'btn-invisible sync-btn-labeled' : 'btn-icon'} sync-btn is-${status.state}`}
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      <Icon className={status.state === 'syncing' ? 'spin' : undefined} />
      {labeled && <span>{SHORT[status.state] ?? ''}</span>}
    </button>
  )
}
