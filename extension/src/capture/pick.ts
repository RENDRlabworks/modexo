import type { Rect } from '../shared'
import { isBox, rectOf, view } from './page'
import { clear, el, isOurs, place, show, takeFocus } from './ui'

/** What to make of the chosen part. */
export type Mode = 'picture' | 'clip'

export interface Choice {
  mode: Mode
  /** What was clicked. Null when a box was drawn or the whole view was taken. */
  element: Element | null
  rect: Rect
}

const CONTROLS =
  'button, a[href], input, select, textarea, label, summary, [role=button], [role=link], [role=tab], [role=switch], [role=checkbox], [role=radio], [role=slider], [role=menuitem], [role=option]'
const MEDIA = 'img, video, canvas, svg, iframe, object, embed'

/** A press that moves less than this is a click. */
const DRAG = 6
/** The smallest box worth keeping. */
const LEAST = 8

const isRoot = (e: Element) => e === e.ownerDocument.documentElement || e === e.ownerDocument.body

/** Whether an element is a thing of its own: a control, a picture or a box. */
const isThing = (e: Element) => e.matches(CONTROLS) || e.matches(MEDIA) || isBox(e)

/** Runs along with the text around it, like one word of a headline or one letter of an animated one. */
const isInline = (e: Element) => (e.ownerDocument.defaultView ?? window).getComputedStyle(e).display.startsWith('inline')

/** The next element out: the parent, or the frame or shadow host this one is in. */
function outside(e: Element): Element | null {
  const parent = e.parentElement
  if (parent && !isRoot(parent)) return parent
  const root = e.getRootNode()
  if (!parent && root instanceof ShadowRoot) return root.host
  return e.ownerDocument.defaultView?.frameElement ?? null
}

/** The page's own element under a point, looking into frames from the same site. */
function under(x: number, y: number): Element | null {
  let doc = document
  let frame: Element | null = null
  for (let depth = 0; depth < 4; depth++) {
    const e = doc.elementsFromPoint(x, y).find((n) => !isOurs(n))
    if (!e || isRoot(e)) return frame
    // The parts of a drawing aren't components.
    const found = e.closest('svg') ?? e
    if (!(found instanceof HTMLIFrameElement) || !found.contentDocument) return found
    const r = found.getBoundingClientRect()
    x -= r.left + found.clientLeft
    y -= r.top + found.clientTop
    doc = found.contentDocument
    frame = found
  }
  return frame
}

/**
 * What could be meant by pointing at an element, from the element outward, and the best guess among them. Wrappers
 * the same size as what they hold are left out, so every step is one that can be seen.
 */
function meant(leaf: Element): { steps: Element[]; at: number } {
  const steps: Element[] = []
  let last: Rect | null = null
  for (let e: Element | null = leaf; e; e = outside(e)) {
    const r = rectOf(e)
    if (r.w < 2 || r.h < 2) continue
    const same = last && (['x', 'y', 'w', 'h'] as const).every((k) => Math.abs(last![k] - r[k]) < 2)
    if (!same) steps.push(e)
    else if (!isThing(steps[steps.length - 1]) && isThing(e)) steps[steps.length - 1] = e
    last = r
  }
  const { w, h } = view()
  const wholePage = (r: Rect) => r.w >= w * 0.95 && r.h >= h * 0.95
  let at = steps.findIndex(isThing)
  // Nothing but the page behind it: the text itself, all of it.
  if (at < 0 || wholePage(rectOf(steps[at]))) at = steps.findIndex((e) => !isInline(e))
  return { steps, at: Math.max(0, at) }
}

/** Room around an element, for glows and shadows. */
const ROOM = 16

/** The part of the view to keep of an element, scrolling it into view first when it fits there. */
export async function frameOf(element: Element): Promise<Rect> {
  const { w, h } = view()
  const now = rectOf(element)
  if (now.h <= h && (now.y < 0 || now.y + now.h > h)) {
    element.scrollIntoView({ block: 'center', behavior: 'instant' })
    await new Promise((r) => setTimeout(r, 150))
  }
  const r = rectOf(element)
  const x = Math.max(0, r.x - ROOM)
  const y = Math.max(0, r.y - ROOM)
  return { x, y, w: Math.min(w, r.x + r.w + ROOM) - x, h: Math.min(h, r.y + r.h + ROOM) - y }
}

/** Scrolls whatever the pointer is over, since the layer that takes the clicks takes the wheel too. */
function scrollUnder(e: WheelEvent) {
  for (let n = under(e.clientX, e.clientY); n; n = outside(n)) {
    const s = (n.ownerDocument.defaultView ?? window).getComputedStyle(n)
    const down = n.scrollHeight > n.clientHeight && /auto|scroll/.test(s.overflowY) && e.deltaY
    const across = n.scrollWidth > n.clientWidth && /auto|scroll/.test(s.overflowX) && e.deltaX
    if (!down && !across) continue
    e.preventDefault()
    n.scrollBy({ left: e.deltaX, top: e.deltaY, behavior: 'instant' })
    return
  }
}

const ASK: Record<Mode, string> = { picture: 'Click the component', clip: 'Click the component to record' }

/**
 * Lets someone choose a part of the page: click a component, drag a box around it, or take the whole view.
 * Resolves to null when they change their mind, as does calling `cancel`.
 */
export function pick(mode: Mode): { choice: Promise<Choice | null>; cancel: () => void } {
  let finish: (c: Choice | null) => void = () => {}
  const choice = new Promise<Choice | null>((resolve) => {
    const layer = el('div', { class: 'catch' })
    const size = el('span', { class: 'size' })
    const target = el('div', { class: 'target', hidden: true }, size)
    const boxSize = el('span', { class: 'size' })
    const box = el('div', { class: 'box', hidden: true }, boxSize)

    const ask = el('b')
    const setMode = (m: Mode) => {
      mode = m
      ask.textContent = ASK[m]
      picture.ariaPressed = String(m === 'picture')
      clip.ariaPressed = String(m === 'clip')
    }
    const picture = el('button', { textContent: 'Picture', onclick: () => setMode('picture') })
    const clip = el('button', { textContent: 'Clip', title: 'A short video, for things that move', onclick: () => setMode('clip') })
    const bar = el(
      'div',
      { class: 'bar', role: 'toolbar', ariaLabel: 'Save to Modexo' },
      el('span', { role: 'status' }, ask, ' or drag around it'),
      el('span', { class: 'keys' }, el('kbd', { textContent: '↑' }), ' ', el('kbd', { textContent: '↓' }), ' bigger or smaller'),
      el('div', { class: 'seg', role: 'group', ariaLabel: 'Save it as' }, picture, clip),
      el(
        'div',
        { class: 'bar-end' },
        el('button', { class: 'btn bare', onclick: () => whole() }, 'Whole view ', el('kbd', { textContent: 'Enter' })),
        el('button', { class: 'btn bare', onclick: () => finish(null) }, 'Cancel ', el('kbd', { textContent: 'Esc' })),
      ),
    )

    let over: Element | null = null
    let steps: Element[] = []
    let at = 0
    /** Widened or narrowed with the arrow keys. Holds until the pointer leaves it. */
    let set = false
    let pointer: { x: number; y: number } | null = null
    let from: { x: number; y: number } | null = null
    let drawn: Rect | null = null

    const draw = () => {
      const e = steps[at]
      target.hidden = !e || !!drawn
      if (target.hidden) return
      const r = rectOf(e)
      place(target, r)
      size.textContent = `${Math.round(r.w)} × ${Math.round(r.h)}`
      size.className = r.y < 28 ? 'size inside' : 'size'
    }
    const point = () => {
      if (!pointer) return
      const leaf = under(pointer.x, pointer.y)
      if (leaf === over) return draw()
      over = leaf
      if (set && leaf && steps[at]?.contains(leaf)) return draw()
      set = false
      steps = []
      if (leaf) ({ steps, at } = meant(leaf))
      draw()
    }
    const whole = () => finish({ mode, element: null, rect: { x: 0, y: 0, ...view() } })

    layer.onpointerdown = (e) => {
      e.preventDefault()
      if (e.button) return
      layer.setPointerCapture(e.pointerId)
      from = { x: e.clientX, y: e.clientY }
      pointer = from
      point()
    }
    layer.onpointermove = (e) => {
      pointer = { x: e.clientX, y: e.clientY }
      if (!from) return point()
      const { x, y } = pointer
      if (!drawn && Math.hypot(x - from.x, y - from.y) < DRAG) return
      drawn = { x: Math.min(from.x, x), y: Math.min(from.y, y), w: Math.abs(x - from.x), h: Math.abs(y - from.y) }
      target.hidden = true
      box.hidden = false
      place(box, drawn)
      boxSize.textContent = `${Math.round(drawn.w)} × ${Math.round(drawn.h)}`
      boxSize.className = drawn.y < 28 ? 'size inside' : 'size'
    }
    layer.onpointerup = () => {
      if (!from) return
      const rect = drawn
      const element = steps[at]
      from = null
      drawn = null
      box.hidden = true
      if (rect && (rect.w < LEAST || rect.h < LEAST)) return point()
      if (!rect && !element) return
      // Once the click that ends here has been and gone, so it can't land on the page.
      setTimeout(() => finish(rect ? { mode, element: null, rect } : { mode, element, rect: rectOf(element) }))
    }
    layer.onpointercancel = () => {
      from = null
      drawn = null
      box.hidden = true
    }
    layer.oncontextmenu = (e) => e.preventDefault()
    layer.addEventListener('wheel', scrollUnder, { passive: false })

    // Everything the keyboard does while picking happens here: the focus was brought over from the page.
    const onKey = (e: KeyboardEvent) => {
      const onButton = e.composedPath()[0] instanceof HTMLButtonElement
      if (e.key === 'Escape') finish(null)
      else if (e.key === 'Enter' && !onButton) whole()
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const next = steps[at + (e.key === 'ArrowUp' ? 1 : -1)]
        if (next) {
          at = steps.indexOf(next)
          set = true
          draw()
        }
      } else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }

    finish = (c) => {
      finish = () => {}
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', point, true)
      resolve(c)
      clear(layer, target, box, bar)
    }
    show(layer, target, box, bar)
    setMode(mode)
    takeFocus()
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', point, true)
  })
  return { choice, cancel: () => finish(null) }
}
