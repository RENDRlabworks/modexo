import type { CodeFile } from './types'

/**
 * Component registries. Most component libraries publish every component's complete files as a
 * shadcn registry item (JSON with the files, the npm packages they need, other components they need,
 * and the CSS and theme variables they rely on). Docs pages often show only a demo, with the
 * component itself behind a tab, so the registry is the reliable way to get all of it.
 *
 * Shared by the app and the extension. The directory of registries is a snapshot of shadcn/ui's
 * (ui.shadcn.com/r/registries.json), mapping a namespace like @aceternity to its URL template.
 */

export interface RegistryResult {
  /** Component files, named by their path in the library, like components/ui/button.tsx. */
  files: CodeFile[]
  /** npm packages the files import. */
  dependencies: string[]
  /** Where the main item came from. */
  url: string
}

interface Item {
  name?: string
  dependencies?: string[]
  registryDependencies?: string[]
  files?: { path?: string; target?: string; content?: string }[]
  cssVars?: { theme?: Record<string, string>; light?: Record<string, string>; dark?: Record<string, string> }
  css?: Record<string, unknown>
  tailwind?: { config?: { theme?: { extend?: { keyframes?: Record<string, unknown>; animation?: Record<string, string> } } } }
}

export type Fetcher = (url: string) => Promise<unknown>

type Directory = Record<string, string>

let directory: Promise<Directory> | null = null
const loadDirectory = () => (directory ??= import('./registries.json').then((m) => (m.default ?? m) as Directory))

const SHADCN_ADD_RE = /\bshadcn(?:-ui)?(?:@[\w.-]+)?\s+add\s+([^\n]+)/

/** The items a `npx shadcn add ...` command names: URLs, @namespace/name, or bare names. */
export function itemsOfInstall(cmd: string): string[] {
  const m = SHADCN_ADD_RE.exec(cmd)
  if (!m) return []
  return m[1]
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^["']|["']$/g, ''))
    .filter((w) => w && !w.startsWith('-'))
}

export const fill = (template: string, name: string) => template.replace('{name}', name)

/** The registry template whose site a page belongs to, like https://ui.aceternity.com/registry/{name}.json for ui.aceternity.com. */
export async function templateForPage(pageUrl: string): Promise<string | null> {
  let page: URL
  try {
    page = new URL(pageUrl)
  } catch {
    return null
  }
  const dir = await loadDirectory()
  let best: string | null = null
  let bestLen = -1
  for (const template of Object.values(dir)) {
    let u: URL
    try {
      u = new URL(template.replace('{name}', 'x'))
    } catch {
      continue
    }
    const host = (h: string) => h.replace(/^www\./, '')
    if (host(u.hostname) !== host(page.hostname)) continue
    // A library under a path, like example.com/ui, has its registry under the same path.
    const base = u.pathname.split('/').slice(0, -2).join('/')
    if (base && !page.pathname.startsWith(base)) continue
    if (base.length > bestLen) {
      best = template
      bestLen = base.length
    }
  }
  return best
}

/** Turns one item name from an install command into the URLs that might serve it. */
async function urlsForItem(item: string, pageUrl: string): Promise<string[]> {
  if (/^https?:\/\//.test(item)) return /\.json(\?|$)/.test(item) ? [item] : [item, `${item}.json`]
  const ns = /^(@[\w.-]+)\/(.+)$/.exec(item)
  if (ns) {
    const template = (await loadDirectory())[ns[1]]
    return template ? [fill(template, ns[2])] : []
  }
  const template = await templateForPage(pageUrl)
  return template ? [fill(template, item)] : []
}

/** Where a page's component might be published: its install command first, then its URL's last part. */
export async function registryUrls(pageUrl: string, installCommand: string): Promise<string[]> {
  const urls: string[] = []
  for (const item of itemsOfInstall(installCommand)) urls.push(...(await urlsForItem(item, pageUrl)))
  const template = await templateForPage(pageUrl)
  if (template) {
    try {
      const slug = new URL(pageUrl).pathname.split('/').filter(Boolean).pop()
      if (slug && /^[\w.-]+$/.test(slug)) urls.push(fill(template, slug.toLowerCase()))
    } catch {
      /* not a URL */
    }
  }
  return [...new Set(urls)]
}

/**
 * Registry items found by the page's name in the library's index, for libraries that name items
 * differently from their pages: React Bits serves /text-animations/split-text as "SplitText-TS-TW",
 * with JS and plain CSS variants beside it. TypeScript and Tailwind variants come first.
 */
export async function indexUrls(pageUrl: string, get: Fetcher): Promise<string[]> {
  const template = await templateForPage(pageUrl)
  if (!template) return []
  let slug = ''
  try {
    slug = new URL(pageUrl).pathname.split('/').filter(Boolean).pop() ?? ''
  } catch {
    return []
  }
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const want = norm(slug)
  if (!want) return []
  const index = (await get(fill(template, 'registry')).catch(() => null)) as { items?: { name?: unknown }[] } | null
  const names = (index?.items ?? []).map((i) => (typeof i?.name === 'string' ? i.name : '')).filter(Boolean)
  const rank = (n: string) => (/-TS\b/i.test(n) ? 2 : 0) + (/-TW\b/i.test(n) ? 1 : 0)
  return names
    .filter((n) => norm(n.replace(/(-[A-Za-z]{2,3})+$/, '')) === want)
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, 4)
    .map((n) => fill(template, n))
}

/**
 * The URL for an item another library item depends on, or null for a bare name: that's a shadcn/ui
 * component, which the live preview fetches itself.
 */
async function dependencyUrl(dep: string): Promise<string | null> {
  if (/^https?:\/\//.test(dep)) return /\.json(\?|$)/.test(dep) ? dep : `${dep}.json`
  const ns = /^(@[\w.-]+)\/(.+)$/.exec(dep)
  if (ns) {
    const template = (await loadDirectory())[ns[1]]
    return template ? fill(template, ns[2]) : null
  }
  return null
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

/** A registry item's `css` object, like { "@keyframes spin": { to: { transform: "..." } } }, as CSS. */
function cssOf(rules: Record<string, unknown>): string {
  return Object.entries(rules)
    .map(([sel, body]) => {
      if (typeof body === 'string') return `${sel} { ${body} }`
      if (!body || typeof body !== 'object') return ''
      const entries = Object.entries(body as Record<string, unknown>)
      const nested = entries.some(([, v]) => v && typeof v === 'object')
      if (nested) return `${sel} {\n${cssOf(body as Record<string, unknown>)}\n}`
      return `${sel} { ${entries.map(([p, v]) => `${p}: ${v};`).join(' ')} }`
    })
    .filter(Boolean)
    .join('\n')
}

/** The CSS an item's theme variables, CSS rules and (Tailwind 3 style) config add up to. */
function themeCss(item: Item): string {
  const out: string[] = []
  const vars = (o?: Record<string, string>) =>
    Object.entries(o ?? {})
      .map(([k, v]) => `--${k.replace(/^--/, '')}: ${v};`)
      .join(' ')
  const theme = { ...item.cssVars?.theme }
  const ext = item.tailwind?.config?.theme?.extend
  for (const [k, v] of Object.entries(ext?.animation ?? {})) theme[`animate-${k}`] ??= v
  if (Object.keys(theme).length) out.push(`@theme inline { ${vars(theme)} }`)
  if (item.cssVars?.light && Object.keys(item.cssVars.light).length) out.push(`:root { ${vars(item.cssVars.light)} }`)
  if (item.cssVars?.dark && Object.keys(item.cssVars.dark).length) out.push(`.dark { ${vars(item.cssVars.dark)} }`)
  for (const [name, frames] of Object.entries(ext?.keyframes ?? {})) {
    if (item.css?.[`@keyframes ${name}`]) continue
    const steps = Object.entries(frames as Record<string, Record<string, string>>)
      .map(([at, decl]) => `${at} { ${Object.entries(decl).map(([p, v]) => `${kebab(p)}: ${v};`).join(' ')} }`)
      .join(' ')
    out.push(`@keyframes ${name} { ${steps} }`)
  }
  if (item.css) out.push(cssOf(item.css))
  return out.join('\n')
}

const langOf = (path: string) => (/\.css$/.test(path) ? 'css' : /\.(ts|tsx)$/.test(path) ? 'typescript' : 'javascript')

const isItem = (v: unknown): v is Item => !!v && typeof v === 'object' && Array.isArray((v as Item).files)

/**
 * Fetches a registry item and the library items it depends on. Returns null when none of the URLs
 * serves one. Only code and CSS files are kept.
 */
export async function fetchRegistry(urls: string[], get: Fetcher): Promise<RegistryResult | null> {
  let root: { url: string; item: Item } | null = null
  for (const url of urls) {
    try {
      const item = await get(url)
      if (isItem(item) && item.files!.some((f) => typeof f.content === 'string')) {
        root = { url, item }
        break
      }
    } catch {
      /* try the next one */
    }
  }
  if (!root) return null

  const files: CodeFile[] = []
  const deps = new Set<string>()
  const css: string[] = []
  const seen = new Set<string>([root.url])
  const add = (item: Item) => {
    for (const f of item.files ?? []) {
      if (typeof f.content !== 'string') continue
      const path = (f.path || f.target || `${item.name ?? 'component'}.tsx`).replace(/^\/+/, '')
      if (!/\.(tsx?|jsx?|mjs|css)$/.test(path) || files.some((x) => x.name === path)) continue
      files.push({ name: path, lang: langOf(path), content: f.content })
    }
    for (const d of item.dependencies ?? []) deps.add(d.replace(/(.)@[^@/]*$/, '$1'))
    const t = themeCss(item)
    if (t) css.push(t)
  }
  add(root.item)

  let queue = root.item.registryDependencies ?? []
  for (let round = 0; round < 3 && queue.length && seen.size < 25; round++) {
    const next: string[] = []
    await Promise.all(
      queue.map(async (dep) => {
        const url = await dependencyUrl(dep)
        if (!url || seen.has(url)) return
        seen.add(url)
        try {
          const item = await get(url)
          if (!isItem(item)) return
          add(item)
          next.push(...(item.registryDependencies ?? []))
        } catch {
          /* a missing dependency shows up when the preview runs */
        }
      }),
    )
    queue = next
  }

  if (css.length) files.push({ name: 'registry.css', lang: 'css', content: css.join('\n') })
  return { files, dependencies: [...deps], url: root.url }
}

/** The plain fetcher: JSON, or an error for anything else. */
export const fetchJson: Fetcher = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status}`)
  return res.json()
}
