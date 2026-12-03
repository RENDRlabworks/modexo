import { useState } from 'react'
import { domainOf } from '../media'
import { cleanTitle, kindLabel, type CaptureSummary } from '../extension'
import { Sheet } from './Sheet'
import { TrashIcon } from './Icons'

interface Props {
  items: CaptureSummary[]
  onReview: (id: string) => void
  onDiscard: (id: string) => Promise<void>
  onClose: () => void
}

function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** Captures from the extension waiting to be added to the library. */
export function InboxSheet({ items, onReview, onDiscard, onClose }: Props) {
  const [busy, setBusy] = useState<string | null>(null)
  return (
    <Sheet
      title="Inbox"
      onClose={onClose}
      footer={<span className="foot-hint">Captures wait here until you add or discard them.</span>}
    >
      {items.length === 0 ? (
        <p className="inbox-empty">Nothing waiting. Capture from any page with the Modexo extension.</p>
      ) : (
        <ul className="inbox-list">
          {items.map((c) => {
            const detail = [
              kindLabel(c.kind),
              c.files ? `${c.files} ${c.files === 1 ? 'file' : 'files'}` : '',
              c.hasClip && c.kind !== 'clip' && c.kind !== 'video' ? 'clip' : '',
            ]
              .filter(Boolean)
              .join(' · ')
            return (
              <li key={c.id} className="inbox-item">
                <button type="button" className="inbox-main" onClick={() => onReview(c.id)} disabled={busy === c.id}>
                  <span className="inbox-thumb">{c.thumb && <img src={c.thumb} alt="" />}</span>
                  <span className="inbox-text">
                    <span className="inbox-name">{c.name || cleanTitle(c.title) || domainOf(c.url)}</span>
                    <span className="inbox-meta">
                      {c.project && <span className="inbox-project">{c.project.name}</span>}
                      {domainOf(c.url)} · {detail} · {ago(c.createdAt)}
                    </span>
                  </span>
                  <span className="btn btn-sm">Review</span>
                </button>
                <button
                  type="button"
                  className="btn btn-icon btn-invisible"
                  aria-label={`Discard ${c.name || c.title}`}
                  disabled={busy === c.id}
                  onClick={async () => {
                    setBusy(c.id)
                    try {
                      await onDiscard(c.id)
                    } finally {
                      setBusy(null)
                    }
                  }}
                >
                  <TrashIcon />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Sheet>
  )
}
