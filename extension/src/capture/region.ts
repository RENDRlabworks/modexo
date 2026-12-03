import { cancelButton, el, onEscape, ui, type Rect } from './ui'

/**
 * Lets the user drag out a region of the viewport. Enter takes the whole view, Escape cancels.
 * Resolves to the region in CSS pixels, or null when cancelled.
 */
export function selectRegion(hint: string): Promise<Rect | null> {
  return new Promise((resolve) => {
    const shade = el('div', { class: 'shade' })
    const box = el('div', { class: 'box' })
    const size = el('span', { class: 'size' })
    box.append(size)
    box.hidden = true
    const bar = el(
      'div',
      { class: 'hint' },
      el('span', { class: 'dot' }),
      el('span', { innerHTML: hint }),
      el('kbd', { textContent: 'Enter' }),
      'whole view',
      el('kbd', { textContent: 'Esc' }),
      cancelButton(() => done(null)),
    )
    const layer = ui()
    layer.append(shade, box, bar)

    let start: { x: number; y: number } | null = null
    let rect: Rect | null = null
    const draw = (r: Rect) => {
      box.hidden = false
      Object.assign(box.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` })
      size.textContent = `${Math.round(r.w)} × ${Math.round(r.h)}`
    }
    const done = (r: Rect | null) => {
      offEsc()
      window.removeEventListener('keydown', onKey, true)
      shade.remove()
      box.remove()
      bar.remove()
      resolve(r)
    }
    shade.onpointerdown = (e) => {
      e.preventDefault()
      shade.setPointerCapture(e.pointerId)
      start = { x: e.clientX, y: e.clientY }
      rect = null
    }
    shade.onpointermove = (e) => {
      if (!start) return
      rect = {
        x: Math.min(start.x, e.clientX),
        y: Math.min(start.y, e.clientY),
        w: Math.abs(e.clientX - start.x),
        h: Math.abs(e.clientY - start.y),
      }
      draw(rect)
    }
    shade.onpointerup = () => {
      start = null
      // A click without a drag is ignored, so a stray click doesn't capture a sliver.
      if (rect && rect.w >= 8 && rect.h >= 8) done(rect)
      else box.hidden = true
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        done({ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight })
      }
    }
    window.addEventListener('keydown', onKey, true)
    const offEsc = onEscape(() => done(null))
  })
}
