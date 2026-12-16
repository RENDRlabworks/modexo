import { previewPanels } from './tabs'
import { isOurs } from './ui'

/**
 * Finds the live demo of the component on a docs page, for a thumbnail taken without asking.
 *
 * Component libraries show the demo in a box above the code: a ".preview", a "demo-container",
 * an iframe, a canvas. The box picked is the first one down the page in the main column, big
 * enough to be a demo and no taller than the window, that shows no code itself.
 */

const NAMED = /(^|[\s_-])(preview|demo|playground|showcase|example|stage|sandbox)(s)?($|[\s_-])/i
/** Parts of a demo box that are not the demo: its controls, footer, resize handle and so on. */
const PART = /(^|[\s_-])(options|controls|footer|header|handle|resize|bar|indicator|swatch|trigger|toolbar|tabs?|card|panel|list|nav|code)(s)?($|[\s_-])/i

const MIN_W = 160
const MIN_H = 100

interface Candidate {
  el: Element
  top: number
  area: number
  score: number
}

const classOf = (e: Element) => (typeof e.className === 'string' ? e.className : e.getAttribute('class') ?? '')

function named(e: Element): boolean {
  const cls = classOf(e)
    .split(/\s+/)
    // Utility classes like "data-[preview]:block" say nothing about what the box is.
    .filter((c) => c && !/[[\]:]/.test(c))
  const words = [...cls, e.id, e.getAttribute('data-slot') ?? '', e.getAttribute('data-name') ?? '']
  // data-preview, data-preview-container, data-demo and the like.
  const marked = Array.from(e.attributes).some((a) => /^data-(preview|demo|playground|example)(-(container|frame|stage|area|root))?$/.test(a.name))
  return marked || words.some((w) => NAMED.test(w) && !PART.test(w))
}

function visible(e: Element): boolean {
  const s = getComputedStyle(e)
  return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05
}

/** The column the page's content sits in: its main heading, else its first code block. */
function mainColumn(code: Element[]): { left: number; right: number } | null {
  const h1 = Array.from(document.querySelectorAll('h1')).find((h) => h.getClientRects().length)
  const anchor = h1 ?? code.find((c) => c.getClientRects().length)
  if (!anchor) return null
  const r = anchor.getBoundingClientRect()
  return { left: r.left, right: r.left + Math.max(r.width, 200) }
}

export function findPreview(code: Element[]): Element | null {
  const vh = window.innerHeight
  const vw = window.innerWidth
  const shown = code.filter((c) => c.getClientRects().length && visible(c))
  const firstCode = shown.map((c) => c.getBoundingClientRect().top + scrollY).sort((a, b) => a - b)[0] ?? Infinity
  const column = mainColumn(code)

  // The open Preview tab's panel, and what is in it, is where the demo is.
  const panels = previewPanels()
  const pool = new Set<Element>(panels)
  document.querySelectorAll('iframe, canvas, video, [class], [id], [data-slot]').forEach((e) => {
    if (e instanceof HTMLIFrameElement || e instanceof HTMLCanvasElement || e instanceof HTMLVideoElement || named(e)) pool.add(e)
  })

  const found: Candidate[] = []
  for (const e of pool) {
    if (isOurs(e) || e.closest('pre, code, nav, header, footer, aside, dialog, [role="dialog"]')) continue
    const r = e.getBoundingClientRect()
    if (r.width < MIN_W || r.height < MIN_H || r.height > vh * 1.1 || r.width > vw) continue
    if (!visible(e)) continue
    // A box that holds the page's heading is the layout, not a demo.
    if (e.querySelector('h1, nav')) continue
    // A box with code showing in it is the whole example, tabs and all: the demo is inside it.
    if (shown.some((c) => e.contains(c))) continue
    const top = r.top + scrollY
    let score = 0
    if (named(e)) score += 3
    else if (e instanceof HTMLIFrameElement) score += 3
    else score += 1
    if (top <= firstCode) score += 2
    if (panels.some((p) => p.contains(e))) score += 2
    if (column) {
      const overlap = Math.min(r.right, column.right) - Math.max(r.left, column.left)
      if (overlap > Math.min(r.width, column.right - column.left) * 0.5) score += 2
      else score -= 3
    }
    found.push({ el: e, top, area: r.width * r.height, score })
  }
  if (!found.length) return null

  const best = Math.max(...found.map((c) => c.score))
  // Of the best, the first down the page; where boxes nest at the same spot, the outer one.
  const top = found
    .filter((c) => c.score === best)
    .sort((a, b) => a.top - b.top || b.area - a.area)
  let pick = top[0]
  // A canvas or video fills its box: take the box, which has the padding the demo sits in.
  const media = pick.el
  if (media instanceof HTMLCanvasElement || media instanceof HTMLVideoElement) {
    for (let p = media.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) {
      const r = p.getBoundingClientRect()
      if (r.height > vh * 1.1 || r.width > vw || p.querySelector('h1, nav, pre')) break
      if (r.width * r.height <= pick.area * 1.6) pick = { ...pick, el: p }
    }
  }
  return pick.el
}
