import { send, type Rect } from '../shared'
import css from './capture.css?inline'
import { view } from './page'

/**
 * What the extension shows on a page lives in a shadow root, so page styles can't reach it. The host covers the view
 * and lets the pointer through; each piece that needs the pointer turns it back on. It sits in the browser's top
 * layer, above any dialog.
 *
 * Pages close their dialogs and menus on a click, a key press or a focus change outside them, and that dialog may be
 * the thing being saved. So events meant for this UI are caught on the window, before the page sees them, and handed
 * to the `on...` handlers of the elements here.
 */

const TAG = 'modexo-capture'
const MINE = [
  'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick',
  'auxclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'keydown', 'keyup', 'keypress', 'focusin',
]
/** The pointer or the focus going from the page to this UI. Unseen, it leaves menus and hover cards open. */
const LEAVING = ['pointerout', 'pointerleave', 'mouseout', 'mouseleave', 'focusout', 'blur']

let host: HTMLElement | null = null
let layer: HTMLDivElement
/** What had the focus before this UI took it. */
let before: Element | null = null

function relay(e: Event) {
  if (e.target !== host) return
  e.stopPropagation()
  for (const node of e.composedPath()) {
    if (node instanceof ShadowRoot) break
    const run = (node as unknown as Record<string, unknown>)[`on${e.type}`]
    if (typeof run === 'function') run.call(node, e)
  }
}

function hush(e: Event) {
  if (host && (e as MouseEvent | FocusEvent).relatedTarget === host) e.stopImmediatePropagation()
}

/** An open modal dialog makes the rest of the page untouchable, so then the host goes inside it. */
const home = () => Array.from(document.querySelectorAll('dialog:modal')).pop() ?? document.documentElement

function mount() {
  if (!host) {
    host = document.createElement(TAG)
    host.style.cssText =
      'all: initial; display: block; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;'
    host.popover = 'manual'
    const root = host.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = css
    layer = document.createElement('div')
    layer.className = 'layer'
    root.append(style, layer)
    for (const type of MINE) window.addEventListener(type, relay, true)
    for (const type of LEAVING) window.addEventListener(type, hush, true)
  }
  const parent = home()
  if (host.parentNode !== parent) parent.append(host)
  if (!host.matches(':popover-open')) host.showPopover()
}

/** Puts something on the page. */
export function show(...nodes: Node[]) {
  mount()
  layer.append(...nodes)
}

/** Takes things off the page again, and with the last of them every trace of this UI. */
export function clear(...nodes: Element[]) {
  const focused = !!host?.shadowRoot!.activeElement
  nodes.forEach((n) => n.remove())
  if (!host || Array.from(layer.children).some((n) => !n.classList.contains('sink'))) return
  host.remove()
  host = null
  for (const type of MINE) window.removeEventListener(type, relay, true)
  for (const type of LEAVING) window.removeEventListener(type, hush, true)
  if (focused && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
  before = null
}

/** Removes what a version of the extension that has since been replaced left on the page. */
export const sweep = () => document.querySelectorAll(TAG).forEach((n) => n.remove())

type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { class?: string }

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  { class: cls, ...props }: Props<K> = {},
  ...children: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  Object.assign(node, tag === 'button' ? { type: 'button', ...props } : props)
  node.append(...children.filter((c): c is Node | string => !!c))
  return node
}

const SVG = 'http://www.w3.org/2000/svg'
const ICONS = { x: 'M4 4l8 8M12 4l-8 8', plus: 'M8 3v10M3 8h10', check: 'M3 8.5l3.2 3.2L13 5' }

/** Drawn node by node: some pages don't allow markup to be made from text. */
export function icon(name: keyof typeof ICONS, size = 14) {
  const svg = document.createElementNS(SVG, 'svg')
  const set = (e: Element, attrs: Record<string, string | number>) =>
    Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, String(v)))
  set(svg, { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', 'aria-hidden': 'true' })
  set(svg, { 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', ICONS[name])
  svg.append(path)
  return svg
}

export const place = (node: HTMLElement, r: Rect) =>
  Object.assign(node.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` })

export const isOurs = (t: EventTarget | null) => t === host

/**
 * Brings the keyboard here from the page. Focus that sits inside an iframe (a component preview, say) keeps every key
 * press there, Escape included.
 */
export function takeFocus(on?: HTMLElement) {
  mount()
  const active = document.activeElement
  if (active !== host) before = active
  if (active instanceof HTMLIFrameElement) active.blur()
  window.focus()
  if (on) {
    on.focus({ preventScroll: true })
    return
  }
  const sink = layer.querySelector<HTMLElement>('.sink') ?? el('div', { class: 'sink', tabIndex: -1 })
  // First, so Tab goes on to the first button.
  if (!sink.isConnected) layer.prepend(sink)
  sink.focus({ preventScroll: true })
}

/** Escape, wherever the focus is. */
export function onEscape(run: () => void) {
  const h = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopImmediatePropagation()
    run()
  }
  window.addEventListener('keydown', h, true)
  return () => window.removeEventListener('keydown', h, true)
}

const frame = () => new Promise<number>((r) => requestAnimationFrame(r))

/** Until what was just hidden is off the screen. That takes a few frames, and a page heavy with effects draws slowly. */
async function painted() {
  await frame()
  const since = await frame()
  const slowness = (await frame()) - since
  await new Promise((r) => setTimeout(r, Math.min(600, 50 + slowness * 3)))
}

/** A picture of part of the view, without this UI in it. */
export async function screenshot(rect: Rect): Promise<string> {
  if (host) host.style.visibility = 'hidden'
  await painted()
  try {
    return await send<string>({ type: 'shot', rect, viewport: view() })
  } finally {
    if (host) host.style.visibility = ''
  }
}

let closeToast: (() => void) | null = null

export function toast(text: string, opts: { sub?: string; error?: boolean; action?: { label: string; run: () => void } } = {}) {
  closeToast?.()
  let timer = 0
  const close = () => {
    clearTimeout(timer)
    if (closeToast === close) closeToast = null
    clear(node)
  }
  const wait = () => {
    clearTimeout(timer)
    timer = window.setTimeout(close, 7000)
  }
  const { action } = opts
  const node = el(
    'div',
    { class: `toast${opts.error ? ' error' : ''}`, role: opts.error ? 'alert' : 'status' },
    el('span', { class: 'dot' }),
    el('p', {}, text, opts.sub ? el('small', { textContent: opts.sub }) : null),
    action ? el('button', { class: 'btn accent', textContent: action.label, onclick: () => (close(), action.run()) }) : null,
    el('button', { class: 'btn bare icon', ariaLabel: 'Close', onclick: close }, icon('x')),
  )
  // Reaching for the button holds it open.
  node.onpointerenter = () => clearTimeout(timer)
  node.onpointerleave = wait
  show(node)
  closeToast = close
  wait()
}

/** A message about the save before goes away as the next one starts. */
export const quiet = () => closeToast?.()
