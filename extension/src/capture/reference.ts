/**
 * Copies an element's HTML and the computed CSS that makes it look the way it does. Each element
 * in the copy gets a data-mx attribute, and the CSS targets those. Only properties that differ
 * from the browser default for that tag are kept, and inherited ones only where they change, so
 * the result stays readable. It is a reference for recreating the look, not production source.
 */

const MAX_NODES = 600
const MAX_HTML = 200_000
const MAX_CSS = 200_000

const INHERITED = new Set([
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-transform',
  'text-shadow',
  'white-space',
  'cursor',
  '-webkit-text-fill-color',
])

const PROPS = [
  'display', 'position', 'top', 'right', 'bottom', 'left', 'z-index',
  'box-sizing', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-content', 'align-self',
  'flex-grow', 'flex-shrink', 'flex-basis', 'order', 'row-gap', 'column-gap',
  'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row', 'grid-auto-flow',
  'overflow-x', 'overflow-y',
  'color', 'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat', 'background-clip',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
  'outline', 'box-shadow', 'opacity', 'transform', 'transform-origin', 'filter', 'backdrop-filter',
  'mix-blend-mode', 'isolation', 'clip-path', 'mask-image', 'perspective',
  'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing',
  'text-align', 'text-transform', 'text-decoration-line', 'text-shadow', 'white-space', '-webkit-text-fill-color',
  'transition', 'animation-name', 'animation-duration', 'animation-timing-function', 'animation-delay',
  'animation-iteration-count', 'animation-direction', 'animation-fill-mode',
  'cursor', 'pointer-events', 'object-fit', 'aspect-ratio', 'fill', 'stroke', 'stroke-width',
]

/** Sizes of most elements come from their content and layout; these keep an explicit size. */
const SIZED = new Set(['img', 'svg', 'video', 'canvas', 'picture', 'iframe', 'input', 'textarea', 'select', 'button'])

/** Box sides that collapse into one shorthand when all four match. */
const SIDES: [string, string[]][] = [
  ['margin', ['margin-top', 'margin-right', 'margin-bottom', 'margin-left']],
  ['padding', ['padding-top', 'padding-right', 'padding-bottom', 'padding-left']],
  ['border-width', ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width']],
  ['border-style', ['border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style']],
  ['border-color', ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color']],
  ['border-radius', ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius']],
]

let frame: HTMLIFrameElement | null = null
const defaults = new Map<string, Map<string, string>>()

/** Browser default computed styles for a tag, read from a blank, hidden frame. */
function defaultsFor(tag: string, ns: string | null): Map<string, string> {
  const key = `${ns}|${tag}`
  const hit = defaults.get(key)
  if (hit) return hit
  if (!frame) {
    frame = document.createElement('iframe')
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden;pointer-events:none'
    frame.setAttribute('aria-hidden', 'true')
    document.documentElement.append(frame)
  }
  const doc = frame.contentDocument!
  const node = ns ? doc.createElementNS(ns, tag) : doc.createElement(tag)
  const parent = ns === 'http://www.w3.org/2000/svg' && tag !== 'svg' ? doc.createElementNS(ns, 'svg') : doc.body
  if (parent !== doc.body) doc.body.append(parent)
  parent.append(node)
  const cs = frame.contentWindow!.getComputedStyle(node)
  const m = new Map(PROPS.map((p) => [p, cs.getPropertyValue(p)]))
  for (const p of ['width', 'height']) m.set(p, cs.getPropertyValue(p))
  node.remove()
  if (parent !== doc.body) parent.remove()
  defaults.set(key, m)
  return m
}

/** Four sides as the shortest shorthand: "8px", "8px 16px", "8px 16px 4px" or all four. */
function shorthand([t, r, b, l]: string[]) {
  if (t === r && r === b && b === l) return t
  if (t === b && r === l) return `${t} ${r}`
  if (r === l) return `${t} ${r} ${b}`
  return `${t} ${r} ${b} ${l}`
}

/** Drops values that change nothing on screen and folds four sides into shorthands. */
function tidy(out: Map<string, string>, cs: CSSStyleDeclaration) {
  if (cs.transform === 'none') out.delete('transform-origin')
  if (cs.outlineStyle === 'none') out.delete('outline')
  if (out.get('-webkit-text-fill-color') === cs.color) out.delete('-webkit-text-fill-color')
  for (const side of ['top', 'right', 'bottom', 'left']) {
    if (cs.getPropertyValue(`border-${side}-style`) === 'none') {
      // No border on this side: its width and color don't show. The style stays when it
      // differs from the default, since that is what removes a button's border.
      out.delete(`border-${side}-width`)
      out.delete(`border-${side}-color`)
    }
  }
  for (const [short, longs] of SIDES) {
    if (!longs.some((l) => out.has(l))) continue
    // Only fold when every side is known, so a shorthand never resets a side to its default.
    const vals = longs.map((l) => cs.getPropertyValue(l))
    if (short.startsWith('border-') && short !== 'border-radius' && longs.some((l) => !out.has(l))) continue
    longs.forEach((l) => out.delete(l))
    out.set(short, short === 'border-radius' ? shorthand([vals[0], vals[1], vals[2], vals[3]]) : shorthand(vals))
  }
  return Array.from(out, ([k, v]) => `  ${k}: ${v};`)
}

function declarations(e: Element, cs: CSSStyleDeclaration, parent: CSSStyleDeclaration | null, isRoot: boolean): string[] {
  const def = defaultsFor(e.localName, e.namespaceURI === 'http://www.w3.org/1999/xhtml' ? null : e.namespaceURI)
  const out = new Map<string, string>()
  for (const p of PROPS) {
    const v = cs.getPropertyValue(p)
    if (!v) continue
    if (INHERITED.has(p)) {
      // Inherited values only matter where they change, or at the root where nothing passes them down.
      if (parent ? parent.getPropertyValue(p) === v : v === def.get(p)) continue
    } else if (v === def.get(p)) continue
    out.set(p, v)
  }
  const pos = cs.position
  if (isRoot || SIZED.has(e.localName) || pos === 'absolute' || pos === 'fixed') {
    out.set('width', cs.width)
    out.set('height', cs.height)
  }
  return tidy(out, cs)
}

function pseudo(e: Element, which: '::before' | '::after'): string[] {
  const cs = viewOf(e).getComputedStyle(e, which)
  const content = cs.getPropertyValue('content')
  if (!content || content === 'none' || content === 'normal') return []
  const def = defaultsFor('span', null)
  const out = new Map<string, string>([['content', content]])
  for (const p of PROPS) {
    const v = cs.getPropertyValue(p)
    if (v && v !== def.get(p) && !INHERITED.has(p)) out.set(p, v)
  }
  for (const p of ['width', 'height']) {
    const v = cs.getPropertyValue(p)
    if (v && v !== 'auto') out.set(p, v)
  }
  return tidy(out, cs)
}

/** @keyframes rules the captured elements use, from stylesheets the page lets us read. */
function keyframes(doc: Document, names: Set<string>): string[] {
  const out: string[] = []
  const walk = (rules: CSSRuleList) => {
    for (const r of Array.from(rules)) {
      // By type, not instanceof: rules from an iframe belong to its own window's classes.
      if (r.type === CSSRule.KEYFRAMES_RULE && names.has((r as CSSKeyframesRule).name)) {
        out.push(r.cssText)
        names.delete((r as CSSKeyframesRule).name)
      } else if ('cssRules' in r && (r as CSSGroupingRule).cssRules) walk((r as CSSGroupingRule).cssRules)
    }
  }
  for (const sheet of Array.from(doc.styleSheets)) {
    try {
      walk(sheet.cssRules)
    } catch {
      /* cross-origin stylesheet */
    }
  }
  return out
}

/** The window an element lives in, which differs from ours inside an iframe. */
const viewOf = (e: Element) => e.ownerDocument.defaultView ?? window

export function extractReference(root: Element): { html: string; css: string } {
  const clone = root.cloneNode(true) as Element
  const originals = [root, ...Array.from(root.querySelectorAll('*'))]
  const copies = [clone, ...Array.from(clone.querySelectorAll('*'))]
  const blocks: string[] = []
  const anims = new Set<string>()
  const styles = new Map<Element, CSSStyleDeclaration>()

  originals.forEach((orig, i) => {
    const copy = copies[i]
    if (!copy) return
    const tag = orig.localName
    if (tag === 'script' || tag === 'noscript' || tag === 'style' || tag === 'template') {
      copy.remove()
      return
    }
    // Event handler attributes are noise for a reference.
    for (const a of Array.from(copy.attributes)) if (/^on/i.test(a.name)) copy.removeAttribute(a.name)
    if (i >= MAX_NODES) return
    const cs = viewOf(orig).getComputedStyle(orig)
    styles.set(orig, cs)
    copy.setAttribute('data-mx', String(i))
    const parentCs = orig === root ? null : (styles.get(orig.parentElement!) ?? null)
    const decl = declarations(orig, cs, parentCs, orig === root)
    if (decl.length) blocks.push(`[data-mx="${i}"] {\n${decl.join('\n')}\n}`)
    for (const w of ['::before', '::after'] as const) {
      const p = pseudo(orig, w)
      if (p.length) blocks.push(`[data-mx="${i}"]${w} {\n${p.join('\n')}\n}`)
    }
    cs.animationName
      .split(',')
      .map((n) => n.trim())
      .filter((n) => n && n !== 'none')
      .forEach((n) => anims.add(n))
  })

  let html = clone.outerHTML
  if (html.length > MAX_HTML) html = `${html.slice(0, MAX_HTML)}\n<!-- Cut off: the element's HTML was longer than ${MAX_HTML / 1000} KB. -->`
  let css = [...blocks, ...keyframes(root.ownerDocument, anims)].join('\n\n')
  if (originals.length > MAX_NODES) css += `\n\n/* Styles cover the first ${MAX_NODES} elements of ${originals.length}. */`
  if (css.length > MAX_CSS) css = `${css.slice(0, MAX_CSS)}\n/* Cut off: the CSS was longer than ${MAX_CSS / 1000} KB. */`
  return { html, css }
}
