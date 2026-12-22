import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { SyncStatus } from '../sync'
import { folderOn, type FolderStatus } from '../folder'
import { describeFolder, relativeTime } from './SyncButton'
import { CloudIcon, FolderIcon, PanelIcon } from './Icons'
import { Logomark } from './Logomark'
import { Places, Row, type PlacesProps } from './Places'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

interface Props extends PlacesProps {
  onHome: () => void
  rail: boolean
  onRail: (rail: boolean) => void
  /** A card is being dragged. */
  carrying: boolean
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
      <Logomark className="brand-mark" />
      Modexo
    </a>
  )
}

const SYNC_NOTE: Partial<Record<SyncStatus['state'], string>> = {
  syncing: 'Syncing',
  'signed-out': 'Sync is off',
  offline: 'Offline',
  error: 'Sync failed',
  unconfigured: 'Sync is not set up',
}

/** The laptop sidebar: the library, its categories and projects. It collapses to a rail of icons with tooltips. */
export function Sidebar({ onHome, rail: railed, onRail, carrying, sync, onSync, folder, onFolder, settings, ...places }: Props) {
  // Taking a card onto the rail opens it over the page, so the names show without the grid moving.
  const [peeking, setPeeking] = useState(false)
  const peek = railed && carrying && peeking
  const rail = railed && !peek
  useEffect(() => {
    if (!carrying) setPeeking(false)
  }, [carrying])

  const asideRef = useRef<HTMLElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)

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
      pill.style.opacity = row.matches('.is-on, .is-naming') ? '0' : '1'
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

  const syncOn = ['synced', 'syncing', 'offline', 'error'].includes(sync.state)
  // The library folder, when there is one, is what the footer shows: it is where the library lives.
  const inFolder = folderOn(folder)
  const idTitle = inFolder ? folder.name : syncOn ? 'Synced library' : 'This device'
  const idState = inFolder ? folder.state : sync.state
  const syncClickable = inFolder || !['checking', 'unavailable'].includes(sync.state)
  const syncNote = inFolder
    ? describeFolder(folder)
    : sync.state === 'synced'
      ? `Synced ${relativeTime(sync.lastSync)}`
      : (SYNC_NOTE[sync.state] ?? 'Stored on this device')

  return (
    <aside
      ref={asideRef}
      className={`sidebar${rail ? ' is-rail' : ''}${peek ? ' is-peeking' : ''}`}
      aria-label="Library"
      onPointerMove={(e) => hoverTo((e.target as Element).closest<HTMLElement>('.side-row, .side-id'))}
      onPointerLeave={() => hoverTo(null)}
      onDragEnter={() => setPeeking(true)}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setPeeking(false)}
    >
      <div className="side-head">
        <a
          className="side-brand"
          href="./"
          onClick={(e) => {
            e.preventDefault()
            onHome()
          }}
        >
          <Logomark className="side-mark" />
          <span className="side-name" data-lab>
            Modexo
          </span>
        </a>
      </div>

      <nav className="side-body" data-hover-box>
        <div className="side-hover" />
        <Places {...places} />
      </nav>

      <div className="side-foot" data-hover-box>
        <div className="side-hover" />
        {settings}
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
          onClick={inFolder ? onFolder : onSync}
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
