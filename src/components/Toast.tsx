import { XIcon } from './Icons'

export interface ToastMsg {
  id: number
  text: string
  tone?: 'error'
  /** A toast with an action stays until it is used or dismissed. */
  action?: { label: string; run: () => void }
}

export function Toasts({ items, onDismiss }: { items: ToastMsg[]; onDismiss: (id: number) => void }) {
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div
          key={t.id}
          className={`toast${t.tone === 'error' ? ' is-error' : ''}${t.action ? ' has-action' : ''}`}
          role={t.tone === 'error' ? 'alert' : 'status'}
        >
          <span>{t.text}</span>
          {t.action && (
            <>
              <button
                type="button"
                className="toast-btn"
                onClick={() => {
                  onDismiss(t.id)
                  t.action!.run()
                }}
              >
                {t.action.label}
              </button>
              <button type="button" className="toast-btn toast-close" aria-label="Dismiss" onClick={() => onDismiss(t.id)}>
                <XIcon />
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
