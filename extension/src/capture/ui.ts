import { send } from '../shared'

/**
 * The capture UI lives in a shadow root on a fixed, full-viewport host so page styles can't
 * reach it. The host lets clicks through; each piece that needs the pointer turns it back on.
 */

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.layer { position: fixed; inset: 0; pointer-events: none; font: 13px/1.4 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; color: #fafafa; -webkit-font-smoothing: antialiased; }
.hint { position: fixed; top: 16px; left: 50%; translate: -50% 0; display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-radius: 999px; background: rgba(9,9,11,.92); box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 12px 32px rgba(0,0,0,.4); white-space: nowrap; pointer-events: auto; }
.hint b { color: #c8f53c; font-weight: 600; }
kbd { font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; padding: 1px 5px; border-radius: 4px; background: rgba(255,255,255,.1); color: #d4d4d8; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #c8f53c; flex: none; }
.dot.rec { background: #e5484d; animation: blink 1s steps(2) infinite; }
@keyframes blink { 50% { opacity: .3 } }
.dot.busy { animation: pulse 900ms ease-in-out infinite alternate; }
@keyframes pulse { to { opacity: .25 } }
.btn { all: unset; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 12px; border-radius: 8px; background: rgba(255,255,255,.08); color: #fafafa; font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap; }
.btn:hover { background: rgba(255,255,255,.14); }
.btn:focus-visible { outline: 2px solid #c8f53c; outline-offset: 2px; }
.btn.accent { background: #c8f53c; color: #0a0f00; }
.btn.accent:hover { background: #d6ff5c; }
.btn.danger { background: #e5484d; color: #fff; }
.btn[disabled] { opacity: .45; cursor: default; }
.btn.icon { width: 30px; padding: 0; }
.toast { position: fixed; right: 16px; bottom: 16px; display: flex; align-items: center; gap: 12px; max-width: min(420px, calc(100vw - 32px)); padding: 10px 10px 10px 14px; border-radius: 12px; background: rgba(9,9,11,.96); box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 16px 40px rgba(0,0,0,.45); pointer-events: auto; animation: rise 180ms cubic-bezier(.2,.8,.2,1); }
.toast.error .dot { background: #e5484d; }
.toast-text { flex: 1; min-width: 0; }
.toast-text small { display: block; color: #a1a1aa; font-size: 12px; }
@keyframes rise { from { opacity: 0; translate: 0 8px } }
.catch { position: fixed; inset: 0; pointer-events: auto; cursor: crosshair; background: transparent; }
.btn.sm { height: 24px; padding: 0 9px; border-radius: 999px; font-size: 12px; }
.sink { position: fixed; width: 1px; height: 1px; opacity: 0; outline: none; }
.shade { position: fixed; inset: 0; pointer-events: auto; cursor: crosshair; background: rgba(0,0,0,.28); }
.box { position: fixed; border: 1.5px solid #c8f53c; box-shadow: 0 0 0 9999px rgba(0,0,0,.42); pointer-events: none; }
.size { position: absolute; left: -1.5px; top: calc(100% + 6px); padding: 2px 6px; border-radius: 5px; background: #c8f53c; color: #0a0f00; font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; }
.pick { position: fixed; border: 1.5px solid #c8f53c; background: rgba(200,245,60,.12); pointer-events: none; transition: all 60ms linear; border-radius: 2px; }
.pick .size { top: auto; bottom: calc(100% + 6px); }
.panel { position: fixed; top: 16px; right: 16px; bottom: 16px; width: min(400px, calc(100vw - 32px)); display: flex; flex-direction: column; border-radius: 14px; background: rgba(9,9,11,.97); box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 20px 60px rgba(0,0,0,.5); pointer-events: auto; overflow: hidden; animation: rise 180ms cubic-bezier(.2,.8,.2,1); }
.panel-head { display: flex; align-items: center; gap: 10px; padding: 14px 14px 10px 16px; }
.panel-head h2 { all: unset; flex: 1; font-size: 14px; font-weight: 600; }
.panel-sub { padding: 0 16px 12px; color: #a1a1aa; font-size: 12px; }
.panel-body { flex: 1; overflow-x: hidden; overflow-y: auto; padding: 0 8px 8px; }
.panel-foot { display: flex; align-items: center; gap: 8px; padding: 12px 14px; border-top: 1px solid rgba(255,255,255,.08); }
.panel-foot .grow { flex: 1; color: #a1a1aa; font-size: 12px; }
.field { display: flex; flex-direction: column; gap: 4px; padding: 0 16px 12px; }
.field label { color: #a1a1aa; font-size: 12px; }
input[type=text] { all: unset; box-sizing: border-box; display: block; width: 100%; min-width: 0; height: 32px; padding: 0 10px; border-radius: 8px; background: rgba(255,255,255,.06); box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); color: #fafafa; font-size: 13px; }
input[type=text]:focus { box-shadow: inset 0 0 0 1px #c8f53c; }
input.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.item { display: flex; gap: 10px; padding: 10px 8px; border-radius: 10px; }
.item:hover { background: rgba(255,255,255,.04); }
.item.off { opacity: .55; }
.check { all: unset; flex: none; width: 18px; height: 18px; margin-top: 7px; border-radius: 5px; box-shadow: inset 0 0 0 1.5px #52525b; cursor: pointer; display: grid; place-items: center; }
.check[aria-checked=true] { background: #c8f53c; box-shadow: none; }
.check[aria-checked=true]::after { content: ""; width: 9px; height: 5px; border-left: 2px solid #0a0f00; border-bottom: 2px solid #0a0f00; rotate: -45deg; translate: 0 -1px; }
.item-main { flex: 1; min-width: 0; overflow: hidden; display: flex; flex-direction: column; gap: 6px; }
.item-row { display: flex; gap: 6px; align-items: center; }
.item-row input { flex: 1; min-width: 0; }
.tag { flex: none; padding: 2px 6px; border-radius: 5px; background: rgba(255,255,255,.08); color: #d4d4d8; font-size: 11px; }
.tag.accent { background: rgba(200,245,60,.14); color: #c8f53c; }
pre.preview { margin: 0; min-width: 0; max-width: 100%; padding: 8px 10px; max-height: 92px; overflow: hidden; border-radius: 8px; background: rgba(255,255,255,.04); color: #d4d4d8; font: 11.5px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre; mask-image: linear-gradient(#000 70%, transparent); }
.empty { padding: 24px 16px; color: #a1a1aa; text-align: center; }
.outline { position: fixed; border: 2px solid #c8f53c; border-radius: 4px; pointer-events: none; }
.frame { position: fixed; outline: 2px dashed #e5484d; outline-offset: 3px; pointer-events: none; }
.controls { position: fixed; display: flex; align-items: center; gap: 10px; padding: 6px 6px 6px 12px; border-radius: 999px; background: rgba(9,9,11,.94); box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 10px 28px rgba(0,0,0,.4); pointer-events: auto; white-space: nowrap; font-variant-numeric: tabular-nums; }
.count { font-size: 40px; font-weight: 700; color: #c8f53c; text-shadow: 0 2px 12px rgba(0,0,0,.5); }
.video-meta { color: #a1a1aa; font-size: 12px; }
.msg { color: #fda4af; font-size: 12px; }
`

let host: HTMLElement | null = null
let layer: HTMLDivElement | null = null

export function ui(): HTMLDivElement {
  if (layer && host?.isConnected) return layer
  host = document.createElement('modexo-capture')
  host.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;'
  const root = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = CSS
  layer = document.createElement('div')
  layer.className = 'layer'
  root.append(style, layer)
  document.documentElement.append(host)
  return layer
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {},
  ...children: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  const { class: cls, ...rest } = props
  if (cls) node.className = cls
  Object.assign(node, rest)
  for (const c of children) if (c) node.append(c)
  return node
}

export const isOurs = (t: EventTarget | null) => t === host

/**
 * Pulls keyboard focus back to the page itself. When focus sits inside an iframe (a component
 * preview, say), key presses go to the iframe and Escape never reaches the capture UI.
 */
function takeFocus() {
  const layer = ui()
  let sink = layer.querySelector<HTMLDivElement>('.sink')
  if (!sink) {
    sink = el('div', { class: 'sink', tabIndex: -1 })
    layer.append(sink)
  }
  const active = document.activeElement
  if (active instanceof HTMLIFrameElement || active instanceof HTMLFrameElement) active.blur()
  window.focus()
  sink.focus({ preventScroll: true })
}

/** The element's box in the top page's viewport, adding the offsets of any frames it sits in. */
export function rectOf(e: Element) {
  const r = e.getBoundingClientRect()
  let left = r.left
  let top = r.top
  let win = e.ownerDocument.defaultView
  while (win && win !== window) {
    const frame = win.frameElement
    if (!frame) break
    const fr = frame.getBoundingClientRect()
    left += fr.left + frame.clientLeft
    top += fr.top + frame.clientTop
    win = frame.ownerDocument.defaultView
  }
  return { left, top, width: r.width, height: r.height, right: left + r.width, bottom: top + r.height }
}

/** A Cancel button for the hint bar, for when Escape can't get through. */
export const cancelButton = (run: () => void) =>
  el('button', { class: 'btn sm', textContent: 'Cancel', onclick: (e: MouseEvent) => (e.stopPropagation(), run()) })

/** Hides the capture UI for a screenshot, waiting until the page has painted without it. */
export async function hidden<T>(fn: () => Promise<T>): Promise<T> {
  if (host) host.style.visibility = 'hidden'
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  try {
    return await fn()
  } finally {
    if (host) host.style.visibility = ''
  }
}

const viewport = () => ({ w: window.innerWidth, h: window.innerHeight })

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Visible screenshot of the tab, cropped to a rect in CSS pixels. */
export const screenshot = (rect?: Rect) =>
  hidden(() => send<string>({ type: 'shot', rect, viewport: viewport() }))

interface ToastAction {
  label: string
  run: () => void
}

let toastTimer = 0
let toastNode: HTMLElement | null = null

export function toast(
  text: string,
  opts: { sub?: string; action?: ToastAction; actions?: ToastAction[]; error?: boolean; stay?: boolean; busy?: boolean } = {},
) {
  toastNode?.remove()
  clearTimeout(toastTimer)
  const close = el('button', { class: 'btn icon', ariaLabel: 'Close', textContent: '✕' })
  // The last action is the main one.
  const actions = opts.actions ?? (opts.action ? [opts.action] : [])
  const node = el(
    'div',
    { class: `toast${opts.error ? ' error' : ''}`, role: opts.error ? 'alert' : 'status' },
    el('span', { class: `dot${opts.busy ? ' busy' : ''}` }),
    el('div', { class: 'toast-text' }, text, opts.sub ? el('small', { textContent: opts.sub }) : null),
    ...actions.map((a, i) =>
      el('button', { class: `btn${i === actions.length - 1 ? ' accent' : ''}`, textContent: a.label, onclick: () => (node.remove(), a.run()) }),
    ),
    opts.busy ? null : close,
  )
  close.onclick = () => node.remove()
  ui().append(node)
  toastNode = node
  if (!opts.stay) toastTimer = window.setTimeout(() => node.remove(), 7000)
}

export const closeToast = () => {
  clearTimeout(toastTimer)
  toastNode?.remove()
  toastNode = null
}

export function savedToast(id: string, what: string, project = '') {
  toast(project ? `${what} saved for ${project}` : `${what} saved to your Modexo inbox`, {
    sub: project ? 'It waits in your Modexo inbox' : undefined,
    action: { label: 'Review', run: () => send({ type: 'open-app', review: id }).catch((e) => toast(e.message, { error: true })) },
  })
}

/** Name to suggest for a capture: the page's main heading, else its title without the site name. */
export function guessName(within?: Element | null): string {
  const pick = (s: string | null | undefined) => {
    const t = (s ?? '').replace(/\s+/g, ' ').trim()
    return t.length > 1 && t.length <= 80 ? t : ''
  }
  if (within) {
    const label = pick(within.getAttribute('aria-label'))
    if (label) return label
    const h = within.querySelector('h1, h2, h3')
    if (h && pick(h.textContent)) return pick(h.textContent)
  }
  const h1 = Array.from(document.querySelectorAll('h1')).find((h) => h.getClientRects().length && pick(h.textContent))
  if (h1) return pick(h1.textContent)
  const first = document.title.split(/\s+[|·•–—-]\s+/)[0]
  return pick(first) || pick(document.title)
}

export const pageMeta = (name: string) => ({ url: location.href, title: document.title, name })

/** Escape always leaves the current mode, whatever has focus. */
export function onEscape(fn: () => void) {
  takeFocus()
  const h = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      fn()
    }
  }
  window.addEventListener('keydown', h, true)
  return () => window.removeEventListener('keydown', h, true)
}
