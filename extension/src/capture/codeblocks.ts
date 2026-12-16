/** Finds code blocks on a page and works out their language, file name, and install commands. */

export interface Block {
  el: Element
  text: string
  lang: string
  name: string
  hidden: boolean
  install: boolean
}

const LANG_ALIASES: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  javascript: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  typescript: 'typescript',
  css: 'css',
  scss: 'scss',
  html: 'xml',
  xml: 'xml',
  svg: 'xml',
  vue: 'xml',
  svelte: 'xml',
  json: 'json',
  bash: 'bash',
  sh: 'bash',
  shell: 'bash',
  shellscript: 'bash',
  zsh: 'bash',
  console: 'bash',
  terminal: 'bash',
  md: 'markdown',
  markdown: 'markdown',
  py: 'python',
  python: 'python',
  swift: 'swift',
  kotlin: 'kotlin',
}

export const FILE_RE = /^[\w@./[\]-]*[\w-]+\.(tsx?|jsx?|mjs|cjs|css|scss|html|vue|svelte|json|md|mdx|sh|glsl|frag|vert)$/i

function langOf(el: Element): string {
  for (let n: Element | null = el, i = 0; n && i < 4; n = n.parentElement, i++) {
    const own = n.getAttribute('data-language') || n.getAttribute('data-lang')
    if (own) return own.toLowerCase()
    const m = /(?:^|\s)(?:language|lang)-([\w+-]+)/.exec(typeof n.className === 'string' ? n.className : '')
    if (m) return m[1].toLowerCase()
  }
  const code = el.querySelector('code')
  if (code && code !== el) {
    const m = /(?:^|\s)(?:language|lang)-([\w+-]+)/.exec(code.className)
    if (m) return m[1].toLowerCase()
    const d = code.getAttribute('data-language')
    if (d) return d.toLowerCase()
  }
  return ''
}

const shortText = (n: Element) => (n.textContent ?? '').replace(/\s+/g, ' ').trim()

/** A file name shown near the block: a title bar, a caption, or the selected tab above it. */
function nameOf(el: Element, others: Element[]): string {
  const attrs = ['data-filename', 'data-file', 'data-title', 'data-rehype-pretty-code-title', 'title']
  for (let n: Element | null = el, i = 0; n && i < 5; n = n.parentElement, i++) {
    // Past this point the names nearby could belong to another block.
    if (i > 0 && others.some((o) => o !== el && n!.contains(o))) break
    for (const a of attrs) {
      const v = n.getAttribute(a)?.trim()
      if (v && FILE_RE.test(v)) return v
    }
    // Look at what sits before the block inside this ancestor: headers, tabs, captions.
    const candidates = Array.from(
      n.querySelectorAll('figcaption, [data-rehype-pretty-code-title], [role="tab"], button, span, div, p'),
    ).filter((c) => !c.contains(el) && !el.contains(c) && c.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
    const names = candidates.map((c) => ({ c, t: shortText(c) })).filter(({ c, t }) => FILE_RE.test(t) && c.children.length <= 2)
    if (names.length) {
      const active = names.find(({ c }) => c.getAttribute('aria-selected') === 'true' || c.getAttribute('data-state') === 'active')
      return (active ?? names[names.length - 1]).t
    }
  }
  return ''
}

/** Text of a block without line-number gutters. */
/** Code editors (CodeMirror 6 and 5) draw each line as its own element, with no pre around them. */
const EDITOR = '.cm-content, .CodeMirror-code'
const EDITOR_LINE = '.cm-line, .CodeMirror-line'

function textOf(el: Element): string {
  // The whole file, put there by the page's own editor (see read-editors in the background).
  if (el.matches(EDITOR) && el.hasAttribute('data-modexo-text')) return (el.getAttribute('data-modexo-text') ?? '').replace(/\s+$/, '')
  if (el.matches(EDITOR)) return Array.from(el.querySelectorAll(EDITOR_LINE), (l) => (l.textContent ?? '').replace(/\u00a0/g, ' ')).join('\n').replace(/\s+$/, '')
  const copy = el.cloneNode(true) as Element
  copy
    .querySelectorAll('[class*="line-number"], [class*="linenumber"], [class*="lineno"], [class*="gutter"], [data-line-number], .token-line-number, button')
    .forEach((n) => n.remove())
  return (copy.textContent ?? '').replace(/ /g, ' ').replace(/^\n+|\s+$/g, '')
}

const INSTALL_RE = /^\s*(?:\$\s*)?(npm\s+(?:i|install|add)|pnpm\s+(?:add|i|install)|yarn\s+add|bun\s+(?:add|i|install)|npx|pnpm\s+dlx|bunx|yarn\s+dlx)\b/

export const isInstall = (text: string) => text.split('\n').filter((l) => l.trim()).length <= 3 && INSTALL_RE.test(text)

/** Package names from an install command, without flags or version ranges. npx commands add none. */
export function packagesOf(cmd: string): string[] {
  const line = cmd.split('\n').find((l) => INSTALL_RE.test(l)) ?? ''
  const m = INSTALL_RE.exec(line)
  if (!m || /npx|dlx|bunx/.test(m[1])) return []
  return line
    .slice(m.index + m[0].length)
    .trim()
    .split(/\s+/)
    .filter((w) => w && !w.startsWith('-'))
    .map((w) => w.replace(/(.)@[^@/]*$/, '$1'))
}

export const cleanInstall = (cmd: string) => cmd.trim().replace(/^\$\s*/, '').split('\n')[0].trim()

export function findBlocks(): Block[] {
  const found = new Set<Element>()
  for (const pre of Array.from(document.querySelectorAll('pre'))) found.add(pre)
  for (const ed of Array.from(document.querySelectorAll(EDITOR))) if (!ed.closest('pre')) found.add(ed)
  // Some sites render code in a div with a code element and no pre.
  for (const code of Array.from(document.querySelectorAll('code'))) {
    if (!code.closest('pre') && (code.textContent ?? '').includes('\n')) found.add(code)
  }
  const els = Array.from(found).filter((e) => !Array.from(found).some((o) => o !== e && o.contains(e)))
  const seen = new Set<string>()
  const blocks: Block[] = []
  for (const e of els) {
    if (e.closest('modexo-capture')) continue
    const text = textOf(e)
    if (text.trim().length < 2 || seen.has(text.trim())) continue
    seen.add(text.trim())
    const raw = langOf(e)
    const name = nameOf(e, els)
    const ext = /\.(\w+)$/.exec(name)?.[1]?.toLowerCase() ?? ''
    const lang = LANG_ALIASES[raw] ?? LANG_ALIASES[ext] ?? ''
    const r = e.getBoundingClientRect()
    blocks.push({
      el: e,
      text,
      lang,
      name,
      hidden: r.width === 0 || r.height === 0 || getComputedStyle(e).visibility === 'hidden',
      install: isInstall(text),
    })
  }
  return blocks
}
