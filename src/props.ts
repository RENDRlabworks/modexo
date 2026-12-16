/**
 * Playground controls, read from a component's source: its props, their TypeScript types and their
 * default values. Numbers get sliders, booleans switches, string unions selects, colours colour
 * pickers, colour lists a row of swatches, and other strings text fields. Props a control can't set
 * (children, class names, styles, callbacks, elements) are left out.
 *
 * This reads the source as text rather than parsing it fully: it scans for balanced brackets, which
 * is enough for the way components declare props, and stays small enough to ship in the app.
 */

export type Control =
  | ({ kind: 'number'; value: number; min: number; max: number; step: number } & Base)
  | ({ kind: 'boolean'; value: boolean } & Base)
  | ({ kind: 'select'; value: string; options: string[] } & Base)
  | ({ kind: 'color'; value: string } & Base)
  | ({ kind: 'colors'; value: string[] } & Base)
  | ({ kind: 'text'; value: string } & Base)

interface Base {
  /** The prop's name. */
  name: string
  label: string
}

export type ControlValue = Control['value']

/** Where a string, template or comment ends, from its first character. */
function skipQuoted(src: string, i: number): number {
  const q = src[i]
  if (q === '/' && src[i + 1] === '/') {
    const end = src.indexOf('\n', i)
    return end < 0 ? src.length : end
  }
  if (q === '/' && src[i + 1] === '*') {
    const end = src.indexOf('*/', i + 2)
    return end < 0 ? src.length : end + 2
  }
  for (let j = i + 1; j < src.length; j++) {
    if (src[j] === '\\') j++
    else if (src[j] === q) return j + 1
  }
  return src.length
}

const OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}', '<': '>' }

/** The index just past the bracket that closes the one at `i`. Angle brackets count only when asked. */
function closeOf(src: string, i: number, angles = false): number {
  const stack: string[] = []
  for (let j = i; j < src.length; j++) {
    const c = src[j]
    if (c === '"' || c === "'" || c === '`' || (c === '/' && (src[j + 1] === '/' || src[j + 1] === '*'))) {
      j = skipQuoted(src, j) - 1
      continue
    }
    if (OPEN[c] && (c !== '<' || angles)) stack.push(OPEN[c])
    else if (c === stack[stack.length - 1] && !(c === '>' && src[j - 1] === '=')) {
      stack.pop()
      if (!stack.length) return j + 1
    }
  }
  return src.length
}

/** Splits on a separator that isn't inside brackets, strings or comments. */
function splitTop(src: string, seps: string): string[] {
  const out: string[] = []
  let depth = 0
  let start = 0
  for (let j = 0; j < src.length; j++) {
    const c = src[j]
    if (c === '"' || c === "'" || c === '`' || (c === '/' && (src[j + 1] === '/' || src[j + 1] === '*'))) {
      j = skipQuoted(src, j) - 1
      continue
    }
    if ('([{<'.includes(c)) depth++
    else if (')]}>'.includes(c) && !(c === '>' && src[j - 1] === '=')) depth = Math.max(0, depth - 1)
    else if (!depth && seps.includes(c)) {
      out.push(src.slice(start, j))
      start = j + 1
    }
  }
  out.push(src.slice(start))
  return out.map((s) => s.trim()).filter(Boolean)
}

const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')

/** A literal value from source text, or undefined when it isn't one. */
function literal(text: string, consts: Map<string, string>, depth = 0): unknown {
  const t = text.trim().replace(/\s+as\s+const$/, '').replace(/\s+as\s+[\w.[\]<>]+$/, '')
  if (/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(t)) return Number(t)
  if (t === 'true' || t === 'false') return t === 'true'
  if (/^(['"])[\s\S]*\1$/.test(t)) return t.slice(1, -1).replace(/\\(['"\\])/g, '$1')
  if (/^`[^`$]*`$/.test(t)) return t.slice(1, -1)
  if (t.startsWith('[') && t.endsWith(']')) {
    const items = splitTop(t.slice(1, -1), ',').map((p) => literal(p, consts, depth))
    return items.every((v) => v !== undefined) ? items : undefined
  }
  if (/^[A-Za-z_$][\w$]*$/.test(t) && consts.has(t) && depth < 3) return literal(consts.get(t)!, consts, depth + 1)
  return undefined
}

/** Top-level `const NAME = value` declarations, for defaults that name a constant. */
function constsOf(src: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of src.matchAll(/^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*/gm)) {
    const start = m.index! + m[0].length
    const c = src[start]
    const end = OPEN[c] ? closeOf(src, start) : src.indexOf('\n', start)
    out.set(m[1], src.slice(start, end < 0 ? undefined : end).replace(/;\s*$/, ''))
  }
  return out
}

/** A type's members, from `interface X {...}`, `type X = {...}`, or an inline `{...}`, following `&` and `extends`. */
function membersOf(typeText: string, src: string, depth = 0): Map<string, string> {
  const out = new Map<string, string>()
  if (depth > 4) return out
  for (const part of splitTop(typeText, '&')) {
    const p = part.trim()
    if (p.startsWith('{')) {
      for (const member of splitTop(stripComments(p.slice(1, closeOf(p, 0) - 1)), ';,\n')) {
        const m = /^(?:readonly\s+)?["']?([A-Za-z_$][\w$]*)["']?\s*(\?)?\s*:\s*([\s\S]+)$/.exec(member)
        if (m && !out.has(m[1])) out.set(m[1], m[3].trim())
      }
      continue
    }
    const name = /^([A-Za-z_$][\w$]*)/.exec(p)?.[1]
    if (!name) continue
    const iface = new RegExp(`interface\\s+${name}\\b[^{]*?(?:extends\\s+([^{]+))?\\{`).exec(src)
    if (iface) {
      const open = iface.index! + iface[0].length - 1
      for (const [k, v] of membersOf(src.slice(open, closeOf(src, open)), src, depth + 1)) if (!out.has(k)) out.set(k, v)
      for (const base of iface[1] ? splitTop(iface[1], ',') : [])
        for (const [k, v] of membersOf(base, src, depth + 1)) if (!out.has(k)) out.set(k, v)
      continue
    }
    const alias = new RegExp(`type\\s+${name}\\b\\s*(?:<[^=]*>)?\\s*=\\s*`).exec(src)
    if (alias) {
      const start = alias.index! + alias[0].length
      let end = start
      // The alias runs until a line that starts something else.
      const rest = src.slice(start)
      const stop = /\n(?=(?:export\s+)?(?:type|interface|const|let|function|class|import)\b)/.exec(rest)
      end = stop ? start + stop.index : src.length
      for (const [k, v] of membersOf(src.slice(start, end).trim().replace(/;$/, ''), src, depth + 1)) if (!out.has(k)) out.set(k, v)
    }
  }
  return out
}

interface Found {
  /** The destructured first parameter, without braces, when it is one. */
  pattern: string | null
  /** The props type's text, when one is given. */
  type: string | null
}

/** Finds a component's definition: its destructured props and their type. */
function findComponent(src: string, name: string): Found | null {
  if (name === 'default') {
    // `export default Aurora` or `export default memo(Aurora)` names the component declared above.
    const named = /export\s+default\s+(?:(?:React\.)?(?:memo|forwardRef)\s*\(\s*)?([A-Za-z_$][\w$]*)\s*\)?\s*;?\s*$/m.exec(src)
    if (named && named[1] !== 'function' && named[1] !== 'class') return findComponent(src, named[1])
  }
  const decl =
    name === 'default'
      ? /export\s+default\s+(?:async\s+)?function\b\s*[\w$]*\s*(<[^>]*>)?\s*\(/.exec(src)
      : new RegExp(`(?:function\\s+${name}\\s*(<[^>]*>)?\\s*\\(|(?:const|let|var)\\s+${name}\\b\\s*(?::\\s*([^=]+))?=\\s*)`).exec(src)
  if (!decl) return null
  let i = decl.index! + decl[0].length
  let typeHint: string | null = null
  // `const X: React.FC<Props> = ...` names the props type in the annotation.
  const annot = name === 'default' ? undefined : decl[2]
  if (annot) typeHint = /<\s*([\s\S]+)>\s*$/.exec(annot.trim())?.[1]?.split(',').pop()?.trim() ?? null
  if (!decl[0].endsWith('(')) {
    // An arrow function, possibly inside forwardRef(...) or memo(...): step into wrappers.
    for (let guard = 0; guard < 4; guard++) {
      const rest = src.slice(i)
      const wrap = /^\s*(?:React\.)?(forwardRef|memo)\s*(<([^()]*)>)?\s*\(/.exec(rest)
      if (wrap) {
        if (wrap[1] === 'forwardRef' && wrap[3]) typeHint ??= splitTop(wrap[3], ',')[1] ?? null
        i += wrap[0].length
        continue
      }
      const fn = /^\s*(?:async\s+)?(?:function\b\s*[\w$]*\s*)?(<[^>]*>)?\s*\(/.exec(rest)
      if (fn) {
        i += fn[0].length
        break
      }
      return null
    }
  }
  // i is just past the opening parenthesis of the parameters.
  const params = src.slice(i - 1, closeOf(src, i - 1))
  const first = splitTop(params.slice(1, -1), ',')[0] ?? ''
  let pattern: string | null = null
  let type: string | null = typeHint
  if (first.startsWith('{')) {
    const end = closeOf(first, 0)
    pattern = first.slice(1, end - 1)
    const after = first.slice(end).trim()
    if (after.startsWith(':')) type = after.slice(1).trim()
  } else {
    const m = /^[A-Za-z_$][\w$]*\s*:\s*([\s\S]+)$/.exec(first)
    if (m) type = m[1].trim()
  }
  return { pattern, type }
}

/** `{ a = 1, b: renamed = "x", ...rest }` → the default for each prop that has one. */
function defaultsOf(pattern: string): Map<string, string | null> {
  const out = new Map<string, string | null>()
  for (const part of splitTop(stripComments(pattern), ',')) {
    if (part.startsWith('...')) continue
    const m = /^([A-Za-z_$][\w$]*)\s*(?::\s*[A-Za-z_$][\w$]*)?\s*(?:=\s*([\s\S]+))?$/.exec(part)
    if (m) out.set(m[1], m[2]?.trim() ?? null)
  }
  return out
}

const SKIP = /^(children|className|style|ref|key|as|asChild|id|render|component|slot)$|ClassName$|Style$|^on[A-Z]|Ref$/
const UNSETTABLE = /=>|ReactNode|ReactElement|JSX\.|CSSProperties|RefObject|MutableRefObject|Ref<|HTMLElement|Element\b|Function\b|Record<|Map<|Set<|Date\b|^\{|\[\]\[\]|MotionValue|Variants|Transition/
const COLOR_RE = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color)\(.*\)|transparent|currentColor|white|black|red|green|blue|yellow|orange|purple|pink|cyan|magenta|gray|grey)$/i
const isColor = (v: unknown) => typeof v === 'string' && COLOR_RE.test(v.trim())
const colorName = (name: string) => /colou?r|fill|stroke|tint|hue|background|^bg|glow|shadowColor|gradient/i.test(name)

const label = (name: string) => {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([a-zA-Z])([0-9])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const decimals = (n: number) => (String(n).split('.')[1] ?? '').length

/** A slider range that fits a default: wide enough to explore, fine enough for its precision. */
function rangeFor(name: string, value: number): { min: number; max: number; step: number } {
  const a = Math.abs(value)
  const signed = value < 0 || /angle|rotat|tilt|offset|skew|shift|direction|^[xyz]$|[XYZ]$/.test(name)
  const words = label(name).toLowerCase().split(' ')
  const has = (...w: string[]) => w.some((x) => words.includes(x))
  if (has('opacity', 'alpha', 'intensity', 'strength', 'ratio', 'amount', 'progress', 'mix', 'blend', 'saturation') && a <= 1)
    return { min: signed ? -1 : 0, max: 1, step: 0.01 }
  if ((has('angle', 'hue') || /rotat/i.test(name)) && a <= 360) return { min: signed ? -360 : 0, max: 360, step: 1 }
  let max: number
  let step: number
  if (Number.isInteger(value) && (a >= 2 || (a === 1 && has('count', 'layers', 'number', 'rows', 'columns', 'cols', 'lines', 'segments', 'octaves', 'items', 'steps', 'sides', 'points', 'particles')))) {
    max = Math.max(10, a * 4)
    step = a >= 200 ? 10 : 1
  } else if (a === 0) {
    max = 10
    step = 0.1
  } else {
    max = Math.max(1, a * 4)
    step = Math.min(0.1, 10 ** -Math.max(1, decimals(value)))
  }
  const nice = 10 ** Math.floor(Math.log10(max))
  max = Math.ceil(max / nice) * nice
  return { min: signed ? -max : 0, max, step }
}

/** A string-literal union, like 'sm' | "md" | 'lg', as its options. */
function unionOf(type: string): string[] | null {
  const parts = splitTop(type.replace(/^\|/, ''), '|')
  if (parts.length < 2) return null
  const out: string[] = []
  for (const p of parts) {
    const m = /^(['"])(.*)\1$/.exec(p)
    if (!m) return null
    out.push(m[2])
  }
  return out
}

function controlFor(name: string, type: string | null, value: unknown): Control | null {
  const base = { name, label: label(name) }
  const t = type?.replace(/\s+/g, ' ').replace(/\s*\|\s*(undefined|null)\b/g, '').trim() ?? null
  if (t && UNSETTABLE.test(t) && !/^(string|number|boolean)(\[\])?$/.test(t)) return null
  const options = t ? unionOf(t) : null
  if (options) return { ...base, kind: 'select', options, value: typeof value === 'string' && options.includes(value) ? value : options[0] }
  if (t === 'boolean' || typeof value === 'boolean') return { ...base, kind: 'boolean', value: value === true }
  if (t === 'number' || typeof value === 'number') {
    const v = typeof value === 'number' ? value : 0
    return { ...base, kind: 'number', value: v, ...rangeFor(name, v) }
  }
  if (Array.isArray(value)) {
    if (value.length && value.every(isColor)) return { ...base, kind: 'colors', value: value as string[] }
    return null
  }
  if (t && t !== 'string' && value === undefined) return null
  if (typeof value === 'string' || t === 'string') {
    const v = typeof value === 'string' ? value : ''
    if (isColor(v) || (!v && colorName(name))) return { ...base, kind: 'color', value: v || '#ffffff' }
    return { ...base, kind: 'text', value: v }
  }
  return null
}

/** Literal props a demo passes to the component, like `speed={2}` or `label="Hi"`. */
export function usageProps(demo: string, name: string): Map<string, unknown> {
  const out = new Map<string, unknown>()
  const at = new RegExp(`<${name.replace(/[.$]/g, '\\$&')}(?=[\\s/>])`).exec(demo)
  if (!at) return out
  const consts = constsOf(demo)
  let i = at.index! + at[0].length
  while (i < demo.length) {
    while (/\s/.test(demo[i])) i++
    if (demo[i] === '>' || (demo[i] === '/' && demo[i + 1] === '>')) break
    const attr = /^([A-Za-z_$][\w$-]*)/.exec(demo.slice(i))
    if (!attr) {
      // A spread like {...props}: skip it.
      if (demo[i] === '{') i = closeOf(demo, i)
      else i++
      continue
    }
    const key = attr[1]
    i += key.length
    while (/\s/.test(demo[i])) i++
    if (demo[i] !== '=') {
      out.set(key, true)
      continue
    }
    i++
    while (/\s/.test(demo[i])) i++
    if (demo[i] === '"' || demo[i] === "'") {
      const end = skipQuoted(demo, i)
      out.set(key, demo.slice(i + 1, end - 1))
      i = end
    } else if (demo[i] === '{') {
      const end = closeOf(demo, i)
      const v = literal(demo.slice(i + 1, end - 1), consts)
      if (v !== undefined) out.set(key, v)
      i = end
    }
  }
  return out
}

/**
 * The controls for a component, given its module's source and export name ('default' for a default
 * export). A demo's literal props become the starting values.
 */
export function controlsFor(src: string, name: string, usage?: Map<string, unknown>): Control[] {
  const found = findComponent(src, name)
  if (!found) return []
  const consts = constsOf(src)
  const defaults = found.pattern ? defaultsOf(found.pattern) : new Map<string, string | null>()
  const types = found.type ? membersOf(found.type, src) : new Map<string, string>()
  const names = [...new Set([...defaults.keys(), ...types.keys()])]
  const out: Control[] = []
  for (const prop of names) {
    if (SKIP.test(prop)) continue
    const raw = defaults.get(prop)
    const value = usage?.has(prop) ? usage.get(prop) : raw ? literal(raw, consts) : undefined
    // A default that isn't a literal (computed, or a function) can't be shown faithfully.
    if (value === undefined && raw && !usage?.has(prop)) continue
    const control = controlFor(prop, types.get(prop) ?? null, value)
    if (control) out.push(control)
  }
  return out.slice(0, 40)
}
