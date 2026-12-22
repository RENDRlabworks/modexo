import { useEffect, useRef, useState, type ReactNode } from 'react'
import { XIcon } from './Icons'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  /** Set to true to play the exit animation; onClose fires when it ends. */
  closing?: boolean
  /** Unsaved changes: closing asks before discarding them, and leaving the page warns. */
  dirty?: boolean
}

export function Sheet({ title, onClose, children, footer, closing, dirty }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const keepRef = useRef<HTMLButtonElement>(null)
  const live = useRef({ dirty, confirming })
  live.current = { dirty, confirming }

  const close = () => {
    if (live.current.dirty && !live.current.confirming) setConfirming(true)
    else setLeaving(true)
  }

  useEffect(() => {
    if (closing) setLeaving(true)
  }, [closing])

  useEffect(() => {
    if (!confirming) return
    // Staying puts the cursor back where it was.
    const was = document.activeElement as HTMLElement | null
    keepRef.current?.focus({ preventScroll: true })
    return () => was?.focus({ preventScroll: true })
  }, [confirming])

  // Back to a clean form (or a save started): nothing left to confirm.
  useEffect(() => {
    if (!dirty) setConfirming(false)
  }, [dirty])

  useEffect(() => {
    if (!dirty || leaving) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [dirty, leaving])

  useEffect(() => {
    if (!leaving) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const t = setTimeout(onClose, reduce ? 0 : 140)
    return () => clearTimeout(t)
  }, [leaving, onClose])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A list or a small field inside the sheet can have an Escape of its own.
      if (e.key !== 'Escape' || (e.target as Element).closest?.('[data-own-escape]')) return
      e.stopPropagation()
      // Esc while asking means keep editing.
      if (live.current.confirming) setConfirming(false)
      else close()
    }
    window.addEventListener('keydown', onKey, true)
    const prev = document.activeElement as HTMLElement | null
    const first = ref.current?.querySelector<HTMLElement>('[data-autofocus]') ?? ref.current
    first?.focus({ preventScroll: true })
    return () => {
      window.removeEventListener('keydown', onKey, true)
      prev?.focus?.({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className={`sheet-layer${leaving ? ' is-leaving' : ''}`}>
      <div className="scrim" onClick={close} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="btn btn-icon btn-invisible" aria-label="Close" onClick={close}>
            <XIcon />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {confirming ? (
          <footer className="sheet-foot sheet-confirm" role="alertdialog" aria-label="Discard unsaved changes?">
            <span>Discard unsaved changes?</span>
            <div className="sheet-confirm-actions">
              <button ref={keepRef} type="button" className="btn" onClick={() => setConfirming(false)}>
                Keep editing
              </button>
              <button type="button" className="btn btn-danger-solid" onClick={() => setLeaving(true)}>
                Discard
              </button>
            </div>
          </footer>
        ) : (
          footer && <footer className="sheet-foot">{footer}</footer>
        )}
      </div>
    </div>
  )
}
