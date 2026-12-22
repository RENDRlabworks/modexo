import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { KebabIcon } from './Icons'

/** Opening and closing a menu: a click elsewhere or Escape closes it, and the arrow keys move through it. */
export function useDropdown() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  const items = () => Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])
  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return
    if (e.key === 'Escape') {
      e.stopPropagation()
      setOpen(false)
      ref.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const list = items()
      const at = list.indexOf(document.activeElement as HTMLElement)
      const next = e.key === 'ArrowDown' ? at + 1 : at < 0 ? list.length - 1 : at - 1
      list[(next + list.length) % list.length]?.focus()
    } else if (e.key === 'Tab') setOpen(false)
  }
  return { open, setOpen, ref, onKeyDown }
}

export interface MenuItem {
  label: string
  icon: ReactNode
  run: () => void
  danger?: boolean
  disabled?: boolean
}

/** A three-dot button with a short menu of less common actions. */
export function KebabMenu({ label, items, className = 'btn-sm' }: { label: string; items: MenuItem[]; className?: string }) {
  const { open, setOpen, ref, onKeyDown } = useDropdown()
  return (
    <div className="menu" ref={ref} onKeyDown={onKeyDown}>
      <button
        type="button"
        className={`btn btn-icon btn-invisible ${className}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <KebabIcon />
      </button>
      {open && (
        <div className="menu-pop is-small" role="menu" aria-label={label}>
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={`menu-item${it.danger ? ' is-danger' : ''}`}
              disabled={it.disabled}
              onClick={() => {
                setOpen(false)
                it.run()
              }}
            >
              {it.icon} {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
