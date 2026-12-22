import type { Rect, Size } from '../shared'

/** Looking at the page itself. What is drawn over it is in ui.ts. */

export const view = (): Size => ({ w: window.innerWidth, h: window.innerHeight })

/** An element's box in the top page's view, adding the offsets of any frames it sits in. */
export function rectOf(e: Element): Rect {
  const r = e.getBoundingClientRect()
  let x = r.left
  let y = r.top
  let win = e.ownerDocument.defaultView
  while (win && win !== window) {
    const frame = win.frameElement
    if (!frame) break
    const fr = frame.getBoundingClientRect()
    x += fr.left + frame.clientLeft
    y += fr.top + frame.clientTop
    win = frame.ownerDocument.defaultView
  }
  return { x, y, w: r.width, h: r.height }
}

const seen = (color: string) => !!color && color !== 'transparent' && !/[,/]\s*0(\.0+)?%?\)$/.test(color)

/** Whether an element has a background, a border or a shadow. */
export function isBox(e: Element) {
  const s = (e.ownerDocument.defaultView ?? window).getComputedStyle(e)
  return (
    seen(s.backgroundColor) ||
    s.backgroundImage !== 'none' ||
    s.boxShadow !== 'none' ||
    (s.backdropFilter ?? 'none') !== 'none' ||
    (['Top', 'Right', 'Bottom', 'Left'] as const).filter(
      (side) => parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== 'none' && seen(s[`border${side}Color`]),
    ).length > 1
  )
}
