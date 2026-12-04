import { extractReference } from './reference'
import { cancelButton, el, isOurs, onEscape, rectOf, screenshot, ui, type Rect } from './ui'

/**
 * Hover to highlight an element, click to choose it. Arrow up widens to the parent, arrow down
 * narrows back. Resolves to the element, or null when cancelled.
 *
 * A transparent layer over the page takes every pointer event while picking, so the page never
 * reacts and an iframe (component docs often show previews in one) can't swallow the click.
 * Same-site iframes are looked into, so the component inside can be picked rather than the frame.
 *
 * With `skip`, the hint bar gets a button of that label that resolves to 'skip'.
 */
export function pickElement(opts: { hint?: string; skip?: string } = {}): Promise<Element | 'skip' | null> {
  return new Promise((resolve) => {
    const catcher = el('div', { class: 'catch' })
    const box = el('div', { class: 'pick' })
    const size = el('span', { class: 'size' })
    box.append(size)
    box.hidden = true
    const bar = el(
      'div',
      { class: 'hint' },
      el('span', { class: 'dot' }),
      el('span', { innerHTML: opts.hint ?? '<b>Click an element</b> to capture it with its HTML and CSS' }),
      el('kbd', { textContent: '\u2191' }),
      el('kbd', { textContent: '\u2193' }),
      'resize',
      el('kbd', { textContent: 'Esc' }),
      opts.skip ? el('button', { class: 'btn sm', textContent: opts.skip, onclick: (e: MouseEvent) => (e.stopPropagation(), done('skip')) }) : null,
      cancelButton(() => done(null)),
    )
    ui().append(catcher, box, bar)

    let target: Element | null = null
    // Elements passed through with arrow up, so arrow down can come back.
    let trail: Element[] = []

    const label = (e: Element) => {
      const id = e.id ? `#${e.id}` : ''
      const cls = typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''
      const r = rectOf(e)
      return `${e.tagName.toLowerCase()}${id}${cls}  ${Math.round(r.width)} \u00d7 ${Math.round(r.height)}`
    }
    const show = () => {
      if (!target || !target.isConnected) {
        box.hidden = true
        return
      }
      const r = rectOf(target)
      box.hidden = false
      Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
      size.textContent = label(target)
      size.style.top = r.top < 28 ? 'calc(100% + 6px)' : ''
      size.style.bottom = r.top < 28 ? 'auto' : ''
    }
    const isRoot = (e: Element) => e === e.ownerDocument.documentElement || e === e.ownerDocument.body

    /** The page element under a point, looking into same-site iframes. */
    const at = (x: number, y: number): Element | null => {
      let doc: Document = document
      let ox = 0
      let oy = 0
      let frame: Element | null = null
      for (let depth = 0; depth < 4; depth++) {
        const e = doc.elementsFromPoint(x - ox, y - oy).find((n) => !isOurs(n)) ?? null
        if (!e || isRoot(e)) return frame
        if (e instanceof HTMLIFrameElement) {
          let inner: Document | null = null
          try {
            inner = e.contentDocument
          } catch {
            /* another site: pick the frame itself */
          }
          if (!inner) return e
          const fr = e.getBoundingClientRect()
          ox += fr.left + e.clientLeft
          oy += fr.top + e.clientTop
          doc = inner
          frame = e
          continue
        }
        return e
      }
      return frame
    }
    /** The next element out: the parent, or the iframe holding this document. */
    const up = (e: Element): Element | null => {
      const p = e.parentElement
      if (p && !isRoot(p)) return p
      const frame = e.ownerDocument.defaultView?.frameElement ?? null
      return frame
    }

    catcher.onpointermove = (e) => {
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
    catcher.onpointerdown = (e) => e.preventDefault()
    catcher.onclick = (e) => {
      e.preventDefault()
      const t = target ?? at(e.clientX, e.clientY)
      if (t) done(t)
    }
    catcher.oncontextmenu = (e) => e.preventDefault()
    const onKey = (e: KeyboardEvent) => {
      if (!target) return
      const parent = up(target)
      if (e.key === 'ArrowUp' && parent) {
        e.preventDefault()
        trail.push(target)
        target = parent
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
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', show, true)
    const offEsc = onEscape(() => done(null))

    let finished = false
    function done(t: Element | 'skip' | null) {
      if (finished) return
      finished = true
      offEsc()
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', show, true)
      catcher.remove()
      box.remove()
      bar.remove()
      resolve(t)
    }
  })
}

/**
 * Screenshot of an element with a little room around it, plus its HTML and CSS. Scrolls it fully
 * into view first when it fits, so the shot shows all of it.
 */
export async function shootElement(target: Element) {
  const r0 = rectOf(target)
  if (r0.height <= window.innerHeight && (r0.top < 0 || r0.bottom > window.innerHeight)) {
    target.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
    await new Promise((res) => setTimeout(res, 120))
  }
  // The padding keeps glows and shadows in the shot.
  const PAD = 16
  const r = rectOf(target)
  const x = Math.max(0, r.left - PAD)
  const y = Math.max(0, r.top - PAD)
  const rect: Rect = { x, y, w: Math.min(window.innerWidth, r.right + PAD) - x, h: Math.min(window.innerHeight, r.bottom + PAD) - y }
  const image = await screenshot(rect)
  return { image, reference: extractReference(target) }
}
