import { useEffect, useRef, useState, type ReactNode } from 'react'
import { XIcon } from './Icons'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  /** Set to true to play the exit animation; onClose fires when it ends. */
  closing?: boolean
}

export function Sheet({ title, onClose, children, footer, closing }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)

  const close = () => setLeaving(true)

  useEffect(() => {
    if (closing) setLeaving(true)
  }, [closing])

  useEffect(() => {
    if (!leaving) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const t = setTimeout(onClose, reduce ? 0 : 140)
    return () => clearTimeout(t)
  }, [leaving, onClose])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close()
      }
    }
    window.addEventListener('keydown', onKey, true)
    const prev = document.activeElement as HTMLElement | null
    const first = ref.current?.querySelector<HTMLElement>('[data-autofocus]') ?? ref.current
    first?.focus({ preventScroll: true })
    return () => {
      window.removeEventListener('keydown', onKey, true)
      prev?.focus?.({ preventScroll: true })
    }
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
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </div>
  )
}
