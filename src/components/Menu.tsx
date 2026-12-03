import { useEffect, useRef, useState } from 'react'
import type { SyncStatus } from '../sync'
import { folderOn, type FolderStatus } from '../folder'
import { describeFolder, describeSync, relativeTime } from './SyncButton'
import { backupIsFresh, isPersisted, lastBackup, NUDGE_AFTER, type Backup } from '../protection'
import { CloudIcon, ContrastIcon, DownloadIcon, FolderIcon, KebabIcon, SettingsIcon, SparkleIcon, SyncIcon, UploadIcon } from './Icons'

export type Theme = 'system' | 'light' | 'dark'

interface Props {
  count: number
  theme: Theme
  onTheme: (t: Theme) => void
  onExport: () => void
  onImport: (file: File) => void
  sync: SyncStatus
  onSyncNow: () => void
  onSignIn: () => void
  onSignOut: () => void
  onAiSettings: () => void
  onFillMissing: () => void
  folder: FolderStatus
  onFolder: () => void
  /** Opens upward, for a trigger at the bottom of the screen. */
  placement?: 'down' | 'up'
  /** Shows a labeled trigger instead of an icon-only one. */
  label?: string
  /** Renders the trigger as a sidebar row. */
  nav?: boolean
}

function formatBytes(n: number) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 ** 3).toFixed(2)} GB`
}

export function Menu({
  count,
  theme,
  onTheme,
  onExport,
  onImport,
  sync,
  onSyncNow,
  onSignIn,
  onSignOut,
  onAiSettings,
  onFillMissing,
  folder,
  onFolder,
  placement = 'down',
  label,
  nav,
}: Props) {
  const signedIn = ['synced', 'syncing', 'offline', 'error'].includes(sync.state)
  const inFolder = folderOn(folder)
  const safe = signedIn || inFolder
  const [open, setOpen] = useState(false)
  const [usage, setUsage] = useState('')
  const [backup, setBackup] = useState<Backup | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    navigator.storage
      ?.estimate?.()
      .then((e) => e.usage != null && setUsage(formatBytes(e.usage)))
      .catch(() => {})
    setBackup(lastBackup())
    isPersisted().then(setPersisted)
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className={`menu${placement === 'up' ? ' menu-up' : ''}`} ref={ref}>
      <button
        type="button"
        className={nav ? `side-row${open ? ' is-on' : ''}` : label ? 'btn btn-invisible menu-labeled' : 'btn btn-icon'}
        aria-label={label ? undefined : 'Library menu'}
        aria-expanded={open}
        aria-haspopup="menu"
        data-tip={nav ? label : undefined}
        data-count={nav ? '' : undefined}
        onClick={() => setOpen(!open)}
      >
        {nav ? (
          <>
            <span className="side-icon" aria-hidden="true">
              <SettingsIcon />
            </span>
            <span className="side-label" data-lab>
              {label}
            </span>
          </>
        ) : label ? (
          <>
            <SettingsIcon /> <span>{label}</span>
          </>
        ) : (
          <KebabIcon />
        )}
      </button>
      <input
        ref={fileRef}
        type="file"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onImport(f)
          e.target.value = ''
        }}
      />
      {open && (
        <div className="menu-pop" role="menu">
          <div className="menu-head">
            <div>
              {count} {count === 1 ? 'entry' : 'entries'}
              {usage && <> · {usage} on this device</>}
            </div>
            {count > 0 && (
              <div className={!backup && !signedIn && count >= NUDGE_AFTER && !inFolder ? 'menu-warn' : undefined}>
                {backup ? `Last backup: ${relativeTime(backup.at)}` : 'No backup yet'}
              </div>
            )}
            {count > 0 && persisted === false && !safe && !backupIsFresh(backup) && (
              <div className="menu-warn">The browser may clear this data when space runs low.</div>
            )}
          </div>
          {folder.state !== 'unsupported' && folder.state !== 'checking' && (
            <>
              {inFolder && (
                <div className="menu-status">
                  {folder.name}: {describeFolder(folder)}
                </div>
              )}
              <button
                type="button"
                role="menuitem"
                className="menu-item"
                onClick={() => {
                  setOpen(false)
                  onFolder()
                }}
              >
                <FolderIcon /> {inFolder ? 'Library folder' : 'Keep library in a folder'}
              </button>
              <div className="menu-sep" />
            </>
          )}
          {sync.state !== 'unavailable' && sync.state !== 'checking' && (
            <>
              <div className="menu-status">{describeSync(sync)}</div>
              {signedIn ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    disabled={sync.state === 'syncing'}
                    onClick={() => {
                      setOpen(false)
                      onSyncNow()
                    }}
                  >
                    <SyncIcon /> Sync now
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    onClick={() => {
                      setOpen(false)
                      onSignOut()
                    }}
                  >
                    <CloudIcon /> Sign out of sync
                  </button>
                </>
              ) : sync.state === 'signed-out' ? (
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setOpen(false)
                    onSignIn()
                  }}
                >
                  <CloudIcon /> Sign in to sync
                </button>
              ) : null}
              <div className="menu-sep" />
            </>
          )}
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            disabled={!count}
            onClick={() => {
              setOpen(false)
              onExport()
            }}
          >
            <DownloadIcon /> Export library
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              setOpen(false)
              fileRef.current?.click()
            }}
          >
            <UploadIcon /> Import library
          </button>
          <div className="menu-sep" />
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            disabled={!count}
            onClick={() => {
              setOpen(false)
              onFillMissing()
            }}
          >
            <SparkleIcon /> Fill in missing details
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              setOpen(false)
              onAiSettings()
            }}
          >
            <SparkleIcon /> AI fill settings
          </button>
          <div className="menu-sep" />
          <div className="menu-theme">
            <ContrastIcon />
            <span>Theme</span>
            <div className="segmented" role="radiogroup" aria-label="Theme">
              {(['dark', 'light', 'system'] as Theme[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={theme === t}
                  className={theme === t ? 'is-on' : ''}
                  onClick={() => onTheme(t)}
                >
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <p className="menu-note">Export saves a backup file of the whole library. Importing one merges it in: newer edits win, nothing gets deleted.</p>
        </div>
      )}
    </div>
  )
}
