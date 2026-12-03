import { el, isOurs, onEscape, ui } from './ui'

/**
 * Hover to highlight an element, click to choose it. Arrow up widens to the parent, arrow down
 * narrows back. Resolves to the element, or null when cancelled.
 */
export function pickElement(): Promise<Element | null> {
  return new Promise((resolve) => {
    const box = el('div', { class: 'pick' })
    const size = el('span', { class: 'size' })
    box.append(size)
    box.hidden = true
    const bar = el(
      'div',
      { class: 'hint' },
      el('span', { class: 'dot' }),
      el('span', { innerHTML: '<b>Click an element</b> to capture it with its HTML and CSS' }),
      el('kbd', { textContent: '↑' }),
      el('kbd', { textContent: '↓' }),
      'resize',
      el('kbd', { textContent: 'Esc' }),
      'cancel',
    )
    ui().append(box, bar)

    let target: Element | null = null
    // Elements passed through with arrow up, so arrow down can come back.
    let trail: Element[] = []

    const label = (e: Element) => {
      const id = e.id ? `#${e.id}` : ''
      const cls = typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''
      const r = e.getBoundingClientRect()
      return `${e.tagName.toLowerCase()}${id}${cls}  ${Math.round(r.width)} × ${Math.round(r.height)}`
    }
    const show = () => {
      if (!target) {
        box.hidden = true
        return
      }
      const r = target.getBoundingClientRect()
      box.hidden = false
      Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
      size.textContent = label(target)
      size.style.top = r.top < 28 ? 'calc(100% + 6px)' : ''
      size.style.bottom = r.top < 28 ? 'auto' : ''
    }
    const at = (x: number, y: number) => {
      const e = document.elementFromPoint(x, y)
      return e && !isOurs(e) && e !== document.documentElement && e !== document.body ? e : null
    }

    const onMove = (e: PointerEvent) => {
      const t = at(e.clientX, e.clientY)
      if (t && t !== target && !trail.length) {
        target = t
        show()
      } else if (t && trail.length && !trail.includes(t) && !target?.contains(t)) {
        trail = []
        target = t
        show()
      }
    }
    const block = (e: Event) => {
      if (isOurs(e.target)) return
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
    }
    const onClick = (e: MouseEvent) => {
      if (isOurs(e.target)) return
      block(e)
      const t = target ?? at(e.clientX, e.clientY)
      if (t) done(t)
    }
    const onKey = (e: KeyboardEvent) => {
      if (!target) return
      if (e.key === 'ArrowUp' && target.parentElement && target.parentElement !== document.body) {
        e.preventDefault()
        trail.push(target)
        target = target.parentElement
        show()
      } else if (e.key === 'ArrowDown' && trail.length) {
        e.preventDefault()
        target = trail.pop()!
        show()
      } else if (e.key === 'Enter') {
        e.preventDefault()
        done(target)
      }
    }
    const opts = { capture: true, passive: false } as const
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('click', onClick, opts)
    for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'auxclick', 'contextmenu']) window.addEventListener(t, block, opts)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', show, true)
    const offEsc = onEscape(() => done(null))

    function done(t: Element | null) {
      offEsc()
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('click', onClick, opts)
      for (const n of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'auxclick', 'contextmenu']) window.removeEventListener(n, block, opts)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', show, true)
      box.remove()
      bar.remove()
      resolve(t)
    }
  })
}
