import { useState } from 'react'
import type { FolderStatus } from '../folder'
import { Sheet } from './Sheet'
import { describeFolder } from './SyncButton'
import { FolderIcon } from './Icons'

interface Props {
  status: FolderStatus
  onChoose: () => Promise<void>
  onAllow: () => Promise<void>
  onSyncNow: () => void
  onStop: () => Promise<void>
  onClose: () => void
}

/** Choosing, checking and letting go of the library folder. */
export function FolderSheet({ status, onChoose, onAllow, onSyncNow, onStop, onClose }: Props) {
  const [closing, setClosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const on = status.state !== 'off' && status.state !== 'unsupported'
  const lost = status.state === 'error' && /moved|deleted/.test(status.message)

  const act = (fn: () => Promise<void>, close = false) => async () => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
      if (close) setClosing(true)
    } finally {
      setBusy(false)
    }
  }

  const primary = !on ? (
    <button type="button" className="btn btn-primary" disabled={busy} onClick={act(onChoose, true)}>
      Choose folder
    </button>
  ) : status.state === 'needs-permission' ? (
    <button type="button" className="btn btn-primary" disabled={busy} onClick={act(onAllow)}>
      Allow access
    </button>
  ) : lost ? (
    <button type="button" className="btn btn-primary" disabled={busy} onClick={act(onChoose)}>
      Choose folder again
    </button>
  ) : (
    <button type="button" className="btn btn-primary" disabled={status.state === 'syncing'} onClick={onSyncNow}>
      Save now
    </button>
  )

  return (
    <Sheet
      title="Library folder"
      onClose={onClose}
      closing={closing}
      footer={
        <>
          {on ? (
            <button type="button" className="btn btn-danger-text" disabled={busy} onClick={act(onStop, true)}>
              Stop using this folder
            </button>
          ) : (
            <span />
          )}
          {primary}
        </>
      }
    >
      <div className="form">
        {on ? (
          <>
            <div className={`folder-card is-${status.state}`}>
              <span className="folder-card-icon" aria-hidden="true">
                <FolderIcon />
              </span>
              <span className="folder-card-text">
                <b>{status.name}</b>
                <small role="status">{describeFolder(status)}</small>
              </span>
              {!lost && (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={act(onChoose)}>
                  Change
                </button>
              )}
            </div>
            <p className="sheet-copy">
              Modexo saves every change to this folder and picks up changes made on your other computers.
              {status.state === 'needs-permission' && ' The browser asks again after a restart, so allow access to carry on.'}
            </p>
            <p className="form-note">
              Stopping leaves the folder and the library in this browser as they are. Modexo just stops saving to it.
            </p>
          </>
        ) : (
          <>
            <p className="sheet-copy">
              Keep your library in a folder on this computer. Put it in Dropbox, iCloud Drive or Google Drive and their
              apps carry it to your other computers, where Modexo picks it up.
            </p>
            <ul className="folder-points">
              <li>Each component gets its own folder with a README, its screenshot and its code, so AI coding tools can read your library too.</li>
              <li>The library stays in this browser as well, so Modexo works offline and saves to the folder as you go.</li>
              <li>Already using a folder on another computer? Choose the same one and the two libraries merge.</li>
            </ul>
            <p className="form-note">If the folder you pick has other files in it, Modexo makes a Modexo folder inside it.</p>
          </>
        )}
      </div>
    </Sheet>
  )
}
