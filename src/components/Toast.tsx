import { useCallback, useEffect, useRef, useState } from 'react'

export interface ToastMsg {
  id: number
  text: string
  tone?: 'error'
  /** A toast replaces the one before it with the same key, so a run of the same action doesn't pile up. */
  key?: string
  action?: { label: string; run: () => void }
}

export type Say = (text: string, more?: Omit<ToastMsg, 'id' | 'text'>) => void

/** The most that show at once. */
const MOST = 3

export function useToasts() {
  const [items, setItems] = useState<ToastMsg[]>([])
  const last = useRef(0)
  const say = useCallback<Say>((text, more) => {
    const item = { ...more, id: ++last.current, text }
    setItems((t) => [...t.filter((x) => !item.key || x.key !== item.key).slice(1 - MOST), item])
  }, [])
  const dismiss = useCallback((id: number) => setItems((t) => t.filter((x) => x.id !== id)), [])
  return { items, say, dismiss }
}

function Toast({ item, onDismiss }: { item: ToastMsg; onDismiss: () => void }) {
  const [held, setHeld] = useState(false)
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss
  const ms = item.action ? 7000 : item.tone === 'error' ? 5000 : 2600
  // Reaching for the button, or reading on, holds it open.
  useEffect(() => {
    if (held) return
    const t = setTimeout(() => dismiss.current(), ms)
    return () => clearTimeout(t)
  }, [held, ms])
  return (
    <div
      className={`toast${item.tone === 'error' ? ' is-error' : ''}${item.action ? ' has-action' : ''}`}
      role={item.tone === 'error' ? 'alert' : undefined}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>{item.text}</span>
      {item.action && (
        <button
          type="button"
          className="toast-btn"
          onClick={() => {
            onDismiss()
            item.action!.run()
          }}
        >
          {item.action.label}
        </button>
      )}
    </div>
  )
}

/** Short messages about what just happened, with a way to take it back when there is one. */
export function Toasts({ items, onDismiss }: { items: ToastMsg[]; onDismiss: (id: number) => void }) {
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <Toast key={t.id} item={t} onDismiss={() => onDismiss(t.id)} />
      ))}
    </div>
  )
}
