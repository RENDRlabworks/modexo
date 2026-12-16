import { controlsFor, usageProps, type Control } from './props'
import { fetchJson, fetchRegistry, fill, templateForPage } from './registry'
import type { CodeFile } from './types'

/**
 * Live preview: turns an entry's saved code into a page that renders the component, run in a
 * sandboxed iframe (scripts only, no same-origin), so captured code can never reach the library.
 *
 * TSX and JSX are transpiled here with Sucrase. npm packages load from esm.sh at view time, with
 * React pinned through an import map so every package shares one copy. Tailwind classes work through
 * Tailwind's browser build. Common docs-site imports that are never shown as code, like `cn` from
 * `@/lib/utils` and `next/image`, get small stand-ins.
 */

export const CDN = 'https://esm.sh'
export const TAILWIND = 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4'
const REACT = '19.1.0'

type Kind = 'module' | 'css' | 'config' | 'html' | 'other'

const extOf = (name: string) => /\.(\w+)$/.exec(name)?.[1]?.toLowerCase() ?? ''
const baseOf = (name: string) => (name.split('/').pop() ?? '').replace(/\.\w+$/, '').toLowerCase()

function kindOf(f: CodeFile): Kind {
  const ext = extOf(f.name)
  const lang = f.lang
  if (/tailwind\.config/i.test(f.name)) return 'config'
  if (ext === 'css' || lang === 'css') return 'css'
  if (ext === 'html' || (!ext && lang === 'xml' && /^\s*</.test(f.content) && !/\bexport\b/.test(f.content))) return 'html'
  const script = ['tsx', 'jsx', 'ts', 'js', 'mjs'].includes(ext) || (!ext && ['typescript', 'javascript'].includes(lang)) || (!ext && !lang && looksLikeCode(f.content))
  if (!script) return 'other'
  if (/(module\.exports\s*=|export\s+default)\s*(\{|config)[\s\S]*\btheme\s*:/.test(f.content) && !/<[A-Za-z]/.test(f.content)) return 'config'
  return 'module'
}

/** Unlabeled text that reads as JavaScript or JSX rather than CSS, a shell command or prose. */
const looksLikeCode = (code: string) => /^\s*(import|export)\b/m.test(code) || /^\s*</.test(code)

/** A usage snippet: bare JSX with no imports or exports, like `<Button>Go</Button>`. */
const isFragment = (code: string) => /^\s*</.test(code) && !/^\s*(import|export)\b/m.test(code)

/** A line that names the file the code under it belongs to, like `// lib/utils.ts`, or a CSS comment that starts with `globals.css`. */
const MARKER_RE = /^(?:\/\/\s*(?:file:\s*)?([\w@.\-/[\]()]+\.([a-z]+))\s*|\/\*\s*([\w@.\-/[\]()]+\.([a-z]+))\b.*\*\/\s*)$/i
const SCRIPT_EXTS = ['tsx', 'jsx', 'ts', 'js', 'mjs']
const toPascal = (s: string) => s.replace(/(^|[-_.\s]+)([a-z0-9])/gi, (_, _sep, c: string) => c.toUpperCase())

interface Part {
  file: CodeFile
  /** The component this part is named after, when a file marker names it: dynamic-island.tsx gives DynamicIsland. */
  prefer?: string
}

/**
 * Some sites put a whole component's files in one code block, each under a comment naming it:
 * the component, its helpers, a notices file, the CSS to merge. The code parts stay together as one
 * module (with the other parts blanked, so line numbers still match the saved file), the CSS is
 * applied, and notes and other files are left out.
 */
function splitBundle(f: CodeFile): Part[] {
  const lines = f.content.split('\n')
  const marks = lines.flatMap((l, i) => {
    const m = MARKER_RE.exec(l.trim())
    return m ? [{ at: i, path: m[1] ?? m[3], ext: (m[2] ?? m[4]).toLowerCase() }] : []
  })
  if (!marks.length || marks.every((m) => SCRIPT_EXTS.includes(m.ext))) return [{ file: f }]
  const code = [...lines]
  const css: string[] = []
  marks.forEach((m, n) => {
    if (SCRIPT_EXTS.includes(m.ext)) return
    const end = marks[n + 1]?.at ?? lines.length
    if (m.ext === 'css') css.push(lines.slice(m.at + 1, end).join('\n'))
    for (let i = m.at; i < end; i++) code[i] = ''
  })
  const first = marks.find((m) => SCRIPT_EXTS.includes(m.ext))
  const parts: Part[] = []
  if (code.some((l) => l.trim())) parts.push({ file: { ...f, content: code.join('\n') }, prefer: first && toPascal(baseOf(first.path)) })
  for (const content of css) parts.push({ file: { name: 'bundled.css', lang: 'css', content } })
  return parts
}

/** Exported component names in the order the source declares them. */
function componentsOf(code: string): string[] {
  const found: { at: number; name: string }[] = []
  for (const m of code.matchAll(/export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Z][\w$]*)/g)) found.push({ at: m.index!, name: m[1] })
  for (const m of code.matchAll(/export\s*\{([^}]*)\}/g))
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim()
      if (name && /^[A-Z]/.test(name)) found.push({ at: m.index!, name })
    }
  return [...new Set(found.sort((a, b) => a.at - b.at).map((x) => x.name))]
}

/** Names a module exports, from its source. Good enough to match imports to saved files. */
function exportsOf(code: string): string[] {
  const out = new Set<string>()
  for (const m of code.matchAll(/export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) out.add(m[1])
  for (const m of code.matchAll(/export\s*\{([^}]*)\}/g))
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim()
      if (name) out.add(name)
    }
  return [...out]
}

/** Can this entry run live? True when it has a component module or an HTML page. */
export function canRunLive(files: CodeFile[]): boolean {
  return files.some((f) => {
    const k = kindOf(f)
    if (k === 'html') return true
    if (k !== 'module') return false
    return isFragment(f.content) || /\bexport\b/.test(f.content)
  })
}

export class LiveError extends Error {}

interface Mod {
  id: string
  /** The name the detail view shows on the file's tab. */
  label: string
  file: CodeFile
  /** Why it didn't compile, when it didn't. */
  error?: string
  code: string
  exports: string[]
  imports: Set<string>
}

const SHIMS: Record<string, string> = {
  'modexo-shim/utils': `import { clsx } from "clsx"; import { twMerge } from "tailwind-merge";
export function cn(...inputs) { return twMerge(clsx(inputs)) }`,
  'modexo-shim/next-image': `import { jsx } from "react/jsx-runtime";
export default function Image({ src, alt = "", fill, priority, quality, placeholder, blurDataURL, loader, unoptimized, style, ...rest }) {
  const s = typeof src === "object" && src ? src.src : src
  return jsx("img", { src: s, alt, style: fill ? { position: "absolute", inset: 0, width: "100%", height: "100%", ...style } : style, ...rest })
}`,
  'modexo-shim/next-link': `import { jsx } from "react/jsx-runtime";
export default function Link({ href, prefetch, replace, scroll, shallow, passHref, legacyBehavior, ...rest }) {
  return jsx("a", { href: typeof href === "object" && href ? href.pathname ?? "#" : href, ...rest })
}`,
  'modexo-shim/next-navigation': `export const useRouter = () => ({ push() {}, replace() {}, back() {}, forward() {}, refresh() {}, prefetch() {} })
export const usePathname = () => "/"
export const useSearchParams = () => new URLSearchParams()
export const useParams = () => ({})
export const redirect = () => {}
export const notFound = () => {}`,
  'modexo-shim/next-dynamic': `import { lazy, Suspense, createElement } from "react";
export default function dynamic(load) { const C = lazy(() => load().then((m) => ("default" in m ? m : { default: m }))); return (p) => createElement(Suspense, { fallback: null }, createElement(C, p)) }`,
  'modexo-shim/next-font': `const font = () => ({ className: "", variable: "", style: {} });
export default new Proxy({}, { get: () => font });
export const Inter = font, Geist = font, Geist_Mono = font, Roboto = font, Poppins = font, Manrope = font;`,
  'modexo-shim/empty': `export default {}`,
}

const NEXT: Record<string, string> = {
  'next/image': 'modexo-shim/next-image',
  'next/legacy/image': 'modexo-shim/next-image',
  'next/link': 'modexo-shim/next-link',
  'next/navigation': 'modexo-shim/next-navigation',
  'next/router': 'modexo-shim/next-navigation',
  'next/dynamic': 'modexo-shim/next-dynamic',
  'next/font/google': 'modexo-shim/next-font',
  'next/font/local': 'modexo-shim/next-font',
}

const isLocal = (s: string) => /^(\.{1,2}\/|@\/|~\/|\/)/.test(s) || /^(components|lib|hooks|utils|app|src)\//.test(s)
const isReact = (s: string) => /^react(\/|$)/.test(s) || s === 'react-dom' || s === 'react-dom/client'

/** `import X, { A, B as C } from` → names wanted from the module: default, A, B. */
function importedNames(clause: string): string[] {
  const names: string[] = []
  const braces = /\{([^}]*)\}/.exec(clause)
  if (braces) for (const p of braces[1].split(',')) {
    const n = p.trim().split(/\s+as\s+/)[0]?.trim()
    if (n) names.push(n)
  }
  if (/^\s*[A-Za-z_$]/.test(clause.replace(/\{[^}]*\}/, '').replace(/\*\s*as\s+\w+/, ''))) names.push('default')
  return names
}

const IMPORT_RE = /(\bimport\s*([\w$*{}\s,]*?)\s*from\s*|\bexport\s*[\w$*{}\s,]*?\s*from\s*|\bimport\s*\(\s*|\bimport\s*)(['"])([^'"\n]+)\3/g

/**
 * shadcn/ui's registry. Component libraries built on shadcn/ui import its base components
 * (`@/components/ui/button`) and hooks without showing their code, since every project that uses
 * them has its own copy. When one isn't saved, the official source is fetched from here: the
 * Tailwind 4 style, which matches the tokens the preview sets up.
 */
export const SHADCN = 'https://ui.shadcn.com/r/styles/new-york-v4'
const SHADCN_RE = /(?:^|\/)(?:ui|hooks)\/([a-z0-9-]+)$/

/** Fetched once per session; null when shadcn/ui has nothing by that name. */
const shadcnCache = new Map<string, Promise<CodeFile[] | null>>()

function fetchShadcn(name: string): Promise<CodeFile[] | null> {
  let hit = shadcnCache.get(name)
  if (!hit) {
    hit = fetch(`${SHADCN}/${name}.json`).then(async (res) => {
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`shadcn/ui answered ${res.status}`)
      const item = (await res.json()) as { files?: { path?: string; content?: string }[] }
      return (item.files ?? [])
        .filter((f) => typeof f.content === 'string' && /\.(tsx?|jsx?)$/.test(f.path ?? ''))
        .map((f) => ({ name: (f.path ?? '').split('/').pop() ?? `${name}.tsx`, lang: 'typescript', content: f.content! }))
    })
    // A failed request can be tried again later; only answers are kept.
    hit.catch(() => shadcnCache.delete(name))
    shadcnCache.set(name, hit)
  }
  return hit
}

type Transform = typeof import('sucrase').transform

/**
 * A line that starts notes, not code: a Markdown heading or rule, or a license header. Some sites put
 * third-party notices or license text under the code in the same block, and it gets saved with it.
 */
const NOTES_RE = /^(#{1,6}\s|-{3,}\s*$|={3,}\s*$|\*{3,}\s*$|(The )?MIT License\b|License\b|Copyright\b|Permission is hereby granted)/i

/** Tries each parser setup in turn. Returns the code, or the first attempt's error. */
function tryTransform(transform: Transform, code: string, attempts: ('typescript' | 'jsx')[][]): { code: string } | { error: Error } {
  let first: Error | null = null
  for (const transforms of attempts) {
    try {
      return { code: transform(code, { transforms, jsxRuntime: 'automatic', production: true, disableESTransforms: true }).code }
    } catch (err) {
      first ??= err as Error
    }
  }
  return { error: first ?? new Error('It could not be parsed.') }
}

/**
 * Transpiles one file. Docs sites often label TypeScript as plain JavaScript, so TypeScript with JSX
 * is tried first whatever the label says, then JSX alone, then TypeScript alone (for angle-bracket
 * casts in .ts files). When it stops on a line that starts notes rather than code, everything from
 * there on is dropped and the code above is used. The first attempt's error is the one reported.
 */
function compile(transform: Transform, m: Mod): string {
  const attempts: ('typescript' | 'jsx')[][] = extOf(m.file.name) === 'ts' ? [['typescript'], ['typescript', 'jsx']] : [['typescript', 'jsx'], ['jsx'], ['typescript']]
  const lines = m.code.split('\n')
  const result = tryTransform(transform, m.code, attempts)
  if ('code' in result) return result.code
  const first = result.error
  const at = /\((\d+):(\d+)\)/.exec(first.message)
  const lineNo = at ? Number(at[1]) : 0
  if (lineNo > 1) {
    // The notes may start a little above the failing line (a heading, then a sentence), so cut at the first.
    const from = lines.slice(0, lineNo).findIndex((l, i) => i > 0 && NOTES_RE.test(l.trim()))
    if (from > 0) {
      const kept = tryTransform(transform, lines.slice(0, from).join('\n'), attempts)
      if ('code' in kept) return kept.code
    }
  }
  const reason = first.message.replace(/^Error transforming[^:]*:\s*/, '').replace(/\s*\(\d+:\d+\)\s*$/, '')
  if (!at) throw new LiveError(`${m.label} doesn't compile: ${reason}`)
  const line = lines[lineNo - 1]?.trim() ?? ''
  const shown = line.length > 70 ? `${line.slice(0, 70)}…` : line
  throw new LiveError(`${m.label} doesn't compile at line ${at[1]} (${reason})${shown ? `: ${shown}` : ''}`)
}

const IMPORT_STMT_RE = /^[ \t]*import\s+([\w$*{}\s,]+?)\s+from\s*(['"])([^'"\n]+)\2\s*;?/gm
const TOP_DECL_RE = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm

/**
 * Some sites put several files in one code block, so the saved file can import the same name twice
 * (each file's own `import { cn } from "@/lib/utils"`), or import a name another part of it declares
 * (utils.ts's `export function cn`). Browsers refuse a module like that. Keeps the first import of
 * each name and drops imports of names the file declares itself.
 */
export function dedupeImports(code: string): string {
  const declared = new Set([...code.matchAll(TOP_DECL_RE)].map((m) => m[1]))
  const seen = new Set<string>()
  return code.replace(IMPORT_STMT_RE, (all, clause: string, q: string, spec: string) => {
    const keep = (name: string) => {
      if (declared.has(name) || seen.has(name)) return false
      seen.add(name)
      return true
    }
    const parts: string[] = []
    const braces = /\{([^}]*)\}/.exec(clause)
    const outside = clause.replace(/\{[^}]*\}/, '').split(',').map((p) => p.trim()).filter(Boolean)
    for (const p of outside) {
      const ns = /^\*\s*as\s+([\w$]+)$/.exec(p)
      const local = ns ? ns[1] : p
      if (keep(local)) parts.push(p)
    }
    if (braces) {
      const named = braces[1]
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
        .filter((p) => keep(p.split(/\s+as\s+/).pop()!.trim()))
      if (named.length) parts.push(`{ ${named.join(', ')} }`)
    }
    // A namespace import can't share a statement with named imports.
    const ns = parts.find((p) => p.startsWith('*'))
    if (ns && parts.length > 1) {
      const rest = parts.filter((p) => p !== ns)
      return `import ${ns} from ${q}${spec}${q};\nimport ${rest.join(', ')} from ${q}${spec}${q};`
    }
    if (!parts.length) return ''
    const kept = `import ${parts.join(', ')} from ${q}${spec}${q};`
    return kept.replace(/\s+/g, ' ') === all.trim().replace(/\s+/g, ' ') ? all : kept
  })
}

export interface Live {
  /** The page to load in the sandbox. */
  html: string
  /** Playground controls for the component's props. Empty when it has none a control can set. */
  controls: Control[]
  /** The component's name, for copying its props as JSX. */
  component: string
}

/** The page to load in the sandbox, and its playground controls. Throws LiveError when the code can't be put together. */
export async function buildLive(saved: CodeFile[], dark: boolean, source = ''): Promise<Live> {
  const parts = saved.flatMap((f, i) => splitBundle(f).map((p) => ({ ...p, label: f.name || `File ${i + 1}` })))
  const files = parts.map((p) => p.file)
  const html = files.filter((f) => kindOf(f) === 'html')
  const css = files.filter((f) => kindOf(f) === 'css').map((f) => f.content)
  const configs = files.filter((f) => kindOf(f) === 'config').map((f) => f.content)
  const sources = parts.filter((p) => kindOf(p.file) === 'module')
  if (!sources.length && html.length) return { html: htmlPage(html[0].content, css, files, dark), controls: [], component: '' }
  if (!sources.length) throw new LiveError('No component code to run.')

  const { transform } = await import('sucrase')
  const prefer = new Map<string, string>()
  const mods: Mod[] = sources.map(({ file, label, prefer: p }, i) => {
    if (p) prefer.set(`modexo-local/${i}`, p)
    return { id: `modexo-local/${i}`, label, file, code: file.content, exports: exportsOf(file.content), imports: new Set() }
  })

  // A bare usage snippet becomes a component that imports what it uses from the other files.
  for (const m of mods) {
    if (!isFragment(m.code)) continue
    const used = [...new Set([...m.code.matchAll(/<([A-Z][\w$]*)/g)].map((x) => x[1]))]
    const lines = used.flatMap((name) => {
      const from = mods.find((o) => o !== m && o.exports.includes(name))
      return from ? [`import { ${name} } from "${from.id}"`] : []
    })
    m.code = `${lines.join('\n')}\nexport default function Usage() {\n  return (<>\n${m.code}\n</>)\n}\n`
    m.exports = ['Usage']
  }

  /** Why an import couldn't be found, for imports that were looked up on shadcn/ui. */
  const missing = new Map<string, string>()

  /** The saved (or fetched) file an import points at, or null. */
  const findLocal = (spec: string, names: string[], self: Mod): string | null => {
    if (/\.(css|scss|sass|less)$/.test(spec)) return 'modexo-shim/empty'
    const base = baseOf(spec)
    const byName = mods.find((o) => o !== self && o.file.name && baseOf(o.file.name) === base)
    if (byName) return byName.id
    const wanted = names.filter((n) => n !== 'default')
    const byExport = wanted.length ? mods.find((o) => o !== self && wanted.every((n) => o.exports.includes(n))) : undefined
    if (byExport) return byExport.id
    if (base === 'utils' || base === 'cn') return 'modexo-shim/utils'
    // shadcn/ui paths are left to the registry rather than guessed at.
    if (SHADCN_RE.test(spec)) return null
    // A lone unnamed component file is very likely the one a demo imports.
    const others = mods.filter((o) => o !== self && !o.file.name && !isFragment(o.file.content))
    if (others.length === 1 && wanted.length && others[0].exports.some((e) => wanted.includes(e) || e === 'default')) return others[0].id
    return null
  }

  const resolveLocal = (spec: string, names: string[], self: Mod): string => {
    const found = findLocal(spec, names, self)
    if (found) return found
    throw new LiveError(missing.get(spec) ?? `It imports ${spec}, which isn't saved with this component. Add that file's code to run it live.`)
  }

  // Fetch the files the saved code imports but doesn't include, and theirs in turn: from the registry
  // of the library it was saved from, then from shadcn/ui for its base components and hooks.
  const library = source ? await templateForPage(source).catch(() => null) : null
  const host = (() => {
    try {
      return new URL(source).hostname.replace(/^www\./, '')
    } catch {
      return 'its library'
    }
  })()
  const fromLibrary = async (name: string) => {
    if (!library) return null
    const found = await fetchRegistry([fill(library, name)], fetchJson).catch(() => null)
    return found?.files.length ? found.files : null
  }
  const asked = new Set<string>()
  let round = [...mods]
  while (round.length) {
    const wants: { spec: string; name: string }[] = []
    for (const m of round) {
      // Imports a bundled block repeats, or of names it declares itself, need nothing fetched.
      for (const x of dedupeImports(m.code).matchAll(IMPORT_RE)) {
        const spec = x[4]
        if (!isLocal(spec) || /\.(css|scss|sass|less)$/.test(spec) || findLocal(spec, importedNames(x[2] ?? ''), m)) continue
        const name = baseOf(spec)
        if (!name || asked.has(name) || (!library && !SHADCN_RE.test(spec))) continue
        asked.add(name)
        wants.push({ spec, name })
      }
    }
    const got = await Promise.all(
      wants.map(async ({ spec, name }) => {
        const own = await fromLibrary(name)
        if (own) return own.map((file) => ({ file, label: `${host} ${file.name}` }))
        const shadcn = SHADCN_RE.exec(spec)?.[1]
        if (!shadcn) {
          missing.set(spec, `It imports ${spec}, which isn't saved with this component and ${host} doesn't publish it. Add that file's code to run it live.`)
          return []
        }
        try {
          const files = await fetchShadcn(shadcn)
          if (!files?.length) missing.set(spec, `It imports ${spec}, which isn't saved with this component and isn't a shadcn/ui component. Add that file's code to run it live.`)
          return (files ?? []).map((file) => ({ file, label: `shadcn/ui ${file.name}` }))
        } catch {
          missing.set(spec, `It uses ${spec} from shadcn/ui, which didn't load. Check your connection and retry.`)
          return []
        }
      }),
    )
    round = []
    for (const { file, label } of got.flat()) {
      if (kindOf(file) === 'css') {
        css.push(file.content)
        continue
      }
      if (mods.some((o) => o.file.name === file.name)) continue
      const m: Mod = { id: `modexo-local/${mods.length}`, label, file, code: file.content, exports: exportsOf(file.content), imports: new Set() }
      mods.push(m)
      round.push(m)
    }
  }

  const bare = (spec: string) => {
    if (NEXT[spec]) return NEXT[spec]
    // shadcn/ui's registry files import their helper as "cn".
    if (spec === 'cn') return 'modexo-shim/utils'
    if (isReact(spec)) return spec
    if (/\.(css|scss|sass|less)$/.test(spec)) return 'modexo-shim/empty'
    return `${CDN}/${spec}?external=react,react-dom`
  }

  const rewrite = (m: Mod, code: string) =>
    code.replace(IMPORT_RE, (all, head: string, clause: string | undefined, q: string, spec: string) => {
      const to = /^modexo-(local|shim)\//.test(spec) ? spec : isLocal(spec) ? resolveLocal(spec, importedNames(clause ?? ''), m) : bare(spec)
      if (to.startsWith('modexo-local/')) m.imports.add(to)
      return to === spec ? all : `${head}${q}${to}${q}`
    })

  for (const m of mods) {
    try {
      m.code = rewrite(m, dedupeImports(compile(transform, m)))
    } catch (err) {
      m.error = (err as Error).message
      // Still work out what it imports, so a file nobody needs can't stop the preview.
      try {
        rewrite(m, m.file.content)
      } catch {
        /* its imports don't matter once it can't run */
      }
    }
  }

  // The entry is the file nothing else imports, preferring a demo or usage file.
  const imported = new Set(mods.flatMap((m) => [...m.imports]))
  const roots = mods.filter((m) => !imported.has(m.id))
  const demo = (m: Mod) => /demo|example|usage|preview/i.test(m.file.name) || m.exports.includes('Usage')
  const entry = roots.find((m) => m.imports.size && demo(m)) ?? roots.find((m) => m.imports.size) ?? roots.find(demo) ?? roots[0] ?? mods[0]

  // Only the entry and what it imports have to work.
  const needed = new Set<Mod>()
  const walk = (m: Mod) => {
    if (needed.has(m)) return
    needed.add(m)
    for (const id of m.imports) {
      const dep = mods.find((o) => o.id === id)
      if (dep) walk(dep)
    }
  }
  walk(entry)
  const broken = [...needed].find((m) => m.error)
  if (broken) throw new LiveError(broken.error)

  const imports: Record<string, string> = {
    react: `${CDN}/react@${REACT}`,
    'react/': `${CDN}/react@${REACT}/`,
    'react-dom': `${CDN}/react-dom@${REACT}?external=react`,
    'react-dom/client': `${CDN}/react-dom@${REACT}/client?external=react`,
    clsx: `${CDN}/clsx`,
    'tailwind-merge': `${CDN}/tailwind-merge`,
  }
  // Which export to show when there's no default or demo: the one the file is named after, then the first.
  const named = entry.file.name ? toPascal(baseOf(entry.file.name)) : undefined
  const order = [...new Set([prefer.get(entry.id), named, ...componentsOf(entry.file.content)].filter((n): n is string => !!n))]

  // The playground's component: the one a demo shows, or the one shown on its own.
  const target = pickTarget(entry, mods, order, (spec, names) => findLocal(spec, names, entry))
  for (const [id, code] of Object.entries(SHIMS)) imports[id] = dataUrl(code)
  imports['modexo-shim/play'] = dataUrl(PLAY)
  for (const m of mods) {
    // Everything that imports the playground's component gets the version that takes the controls' values.
    const code = target && m !== target.mod ? m.code.replace(new RegExp(`(['"])${target.mod.id}\\1`, 'g'), `$1modexo-play/${target.mod.id}$1`) : m.code
    imports[m.id] = dataUrl(code)
  }
  if (target) imports[`modexo-play/${target.mod.id}`] = dataUrl(playModule(target.mod.id, target.key))
  imports['modexo-entry'] = target?.mod === entry ? imports[`modexo-play/${entry.id}`] : imports[entry.id]

  return { html: page({ imports, css, configs, dark, order }), controls: target?.controls ?? [], component: target?.name ?? '' }
}

interface Target {
  mod: Mod
  /** The export: a name, or 'default'. */
  key: string
  /** What it's called in JSX. */
  name: string
  controls: Control[]
}

/**
 * The component the playground controls. When the entry is a demo, it's the imported component the
 * demo renders that has the most settable props, starting from the values the demo passes. Otherwise
 * it's the component the preview shows on its own.
 */
function pickTarget(entry: Mod, mods: Mod[], order: string[], resolve: (spec: string, names: string[]) => string | null): Target | null {
  const src = entry.file.content
  const used = [...new Set([...src.matchAll(/<([A-Z][\w$]*)(?=[\s/>])/g)].map((m) => m[1]))]
  let best: Target | null = null
  for (const stmt of src.matchAll(IMPORT_STMT_RE)) {
    const spec = stmt[3]
    if (!isLocal(spec)) continue
    const id = resolve(spec, importedNames(stmt[1]))
    const mod = id && mods.find((m) => m.id === id)
    if (!mod || mod === entry) continue
    // Local names this statement brings in, and the export each one is.
    const pairs: [string, string][] = []
    const braces = /\{([^}]*)\}/.exec(stmt[1])
    for (const p of braces ? braces[1].split(',') : []) {
      const [from, as] = p.trim().split(/\s+as\s+/)
      if (from?.trim()) pairs.push([(as ?? from).trim(), from.trim()])
    }
    const def = /^\s*([A-Za-z_$][\w$]*)/.exec(stmt[1].replace(/\{[^}]*\}/, ''))
    if (def && def[1] !== 'type') pairs.push([def[1], 'default'])
    for (const [local, key] of pairs) {
      if (!used.includes(local)) continue
      const controls = controlsFor(mod.file.content, key, usageProps(src, local))
      if (controls.length && (!best || controls.length > best.controls.length)) best = { mod, key, name: local, controls }
    }
  }
  if (best) return best
  if (entry.imports.size && used.length) return null
  const exported = componentsOf(src)
  const key = /\bexport\s+default\b/.test(src) ? 'default' : (exported.find((k) => /demo|example|usage|preview/i.test(k)) ?? order.find((k) => exported.includes(k)) ?? exported[0])
  if (!key) return null
  const controls = controlsFor(src, key)
  const name = key === 'default' ? (/export\s+default\s+(?:function\s+|class\s+)?(?:(?:React\.)?(?:memo|forwardRef)\(\s*)?([A-Z][\w$]*)/.exec(src)?.[1] ?? 'Component') : key
  return controls.length ? { mod: entry, key, name, controls } : null
}

/**
 * Takes the playground's values from the app and lays them over the component's own props. A new
 * key from the app remounts it, for components that only read their props when they start.
 */
const PLAY = `import { createElement, useSyncExternalStore } from "react";
let state = { props: {}, key: 0 };
const subs = new Set();
addEventListener("message", (e) => {
  if (e.source !== parent || !e.data || typeof e.data !== "object" || !("modexoProps" in e.data)) return;
  state = { props: e.data.modexoProps || {}, key: e.data.modexoKey || 0 };
  subs.forEach((f) => f());
});
const subscribe = (f) => (subs.add(f), () => subs.delete(f));
const get = () => state;
export function wrap(C) {
  if (!C || (typeof C !== "function" && typeof C !== "object")) return C;
  function Played(p) {
    const s = useSyncExternalStore(subscribe, get);
    return createElement(C, { ...p, ...s.props, key: s.key });
  }
  Played.displayName = (C.displayName || C.name || "Component") + "Playground";
  if (typeof C === "function") Object.assign(Played, C);
  return Played;
}`

/** A module that re-exports a component's module with the playground's version of one export. */
function playModule(id: string, key: string): string {
  const of = JSON.stringify(id)
  return key === 'default'
    ? `import * as M from ${of};\nimport { wrap } from "modexo-shim/play";\nexport * from ${of};\nexport default wrap(M.default);`
    : `import * as M from ${of};\nimport { wrap } from "modexo-shim/play";\nexport * from ${of};\nexport const ${key} = wrap(M.${key});\nexport default M.default;`
}

const dataUrl = (code: string) => `data:text/javascript;charset=utf-8,${encodeURIComponent(code)}`
const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c')

/** shadcn/ui's default tokens, so components that use bg-background, text-muted-foreground and the like look right. */
const TOKENS = `
@custom-variant dark (&:where(.dark, .dark *));
:root { --font-geist-sans: ui-sans-serif, system-ui, sans-serif; --font-geist-mono: ui-monospace, SFMono-Regular, Menlo, monospace; --radius: 0.625rem; --background: oklch(1 0 0); --foreground: oklch(0.145 0 0); --card: oklch(1 0 0); --card-foreground: oklch(0.145 0 0); --popover: oklch(1 0 0); --popover-foreground: oklch(0.145 0 0); --primary: oklch(0.205 0 0); --primary-foreground: oklch(0.985 0 0); --secondary: oklch(0.97 0 0); --secondary-foreground: oklch(0.205 0 0); --muted: oklch(0.97 0 0); --muted-foreground: oklch(0.556 0 0); --accent: oklch(0.97 0 0); --accent-foreground: oklch(0.205 0 0); --destructive: oklch(0.577 0.245 27.325); --border: oklch(0.922 0 0); --input: oklch(0.922 0 0); --ring: oklch(0.708 0 0); }
.dark { --background: oklch(0.145 0 0); --foreground: oklch(0.985 0 0); --card: oklch(0.205 0 0); --card-foreground: oklch(0.985 0 0); --popover: oklch(0.205 0 0); --popover-foreground: oklch(0.985 0 0); --primary: oklch(0.922 0 0); --primary-foreground: oklch(0.205 0 0); --secondary: oklch(0.269 0 0); --secondary-foreground: oklch(0.985 0 0); --muted: oklch(0.269 0 0); --muted-foreground: oklch(0.708 0 0); --accent: oklch(0.269 0 0); --accent-foreground: oklch(0.985 0 0); --destructive: oklch(0.704 0.191 22.216); --border: oklch(1 0 0 / 10%); --input: oklch(1 0 0 / 15%); --ring: oklch(0.556 0 0); }
@theme inline { --color-background: var(--background); --color-foreground: var(--foreground); --color-card: var(--card); --color-card-foreground: var(--card-foreground); --color-popover: var(--popover); --color-popover-foreground: var(--popover-foreground); --color-primary: var(--primary); --color-primary-foreground: var(--primary-foreground); --color-secondary: var(--secondary); --color-secondary-foreground: var(--secondary-foreground); --color-muted: var(--muted); --color-muted-foreground: var(--muted-foreground); --color-accent: var(--accent); --color-accent-foreground: var(--accent-foreground); --color-destructive: var(--destructive); --color-border: var(--border); --color-input: var(--input); --color-ring: var(--ring); --radius-sm: calc(var(--radius) - 4px); --radius-md: calc(var(--radius) - 2px); --radius-lg: var(--radius); --radius-xl: calc(var(--radius) + 4px); }
@layer base { * { border-color: var(--color-border); } }
html, body { margin: 0; min-height: 100%; }
body { min-height: 100vh; display: grid; place-items: center; padding: 24px; box-sizing: border-box; background: var(--background); color: var(--foreground); font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; -webkit-font-smoothing: antialiased; }
#root { display: contents; }
`

/** Saved CSS, minus the v3 directives and imports the browser build doesn't take. */
const cleanCss = (c: string) => c.replace(/^\s*@tailwind\s+[\w-]+;?\s*$/gm, '').replace(/^\s*@import\s+["']tailwindcss[^;]*;?\s*$/gm, '')

/**
 * Runs before Tailwind loads: turns keyframes and animations from a saved tailwind.config into
 * Tailwind 4 theme CSS, so classes like animate-shimmer work. Config snippets are often partial,
 * so a bare `theme: {...}` or `keyframes: {...}` is tried wrapped too.
 */
const CONFIG_SCRIPT = `
(function () {
  var sources = JSON.parse(document.getElementById("modexo-configs").textContent);
  var kebab = function (s) { return s.replace(/[A-Z]/g, function (c) { return "-" + c.toLowerCase(); }); };
  var css = "";
  sources.forEach(function (src) {
    var body = src.replace(/^\\s*import[^\\n]*$/gm, "").replace(/export\\s+default\\s+/, "module.exports = ").replace(/\\bsatisfies\\s+\\w+/g, "").replace(/\\}\\s*as\\s+\\w+/g, "}");
    var tries = [body, "module.exports = {" + body + "}", "module.exports = { theme: { extend: {" + body + "} } }"];
    var cfg = null;
    for (var i = 0; i < tries.length && !cfg; i++) {
      try {
        var module = { exports: {} };
        new Function("module", "exports", "require", tries[i])(module, module.exports, function () { return function () { return {}; }; });
        cfg = module.exports && (module.exports.default || module.exports);
      } catch (e) {}
    }
    if (!cfg) return;
    var theme = cfg.theme || cfg;
    var ext = (theme.extend || theme);
    var kf = Object.assign({}, theme.keyframes, ext.keyframes);
    var an = Object.assign({}, theme.animation, ext.animation);
    var vars = "";
    Object.keys(an).forEach(function (k) { vars += "--animate-" + k + ": " + an[k] + ";"; });
    Object.keys(kf).forEach(function (k) {
      var steps = "";
      Object.keys(kf[k]).forEach(function (at) {
        var decl = "";
        Object.keys(kf[k][at]).forEach(function (p) { decl += kebab(p) + ":" + kf[k][at][p] + ";"; });
        steps += at + "{" + decl + "}";
      });
      vars += "@keyframes " + k + "{" + steps + "}";
    });
    if (vars) css += "@theme {" + vars + "}";
  });
  if (!css) return;
  var s = document.createElement("style");
  s.type = "text/tailwindcss";
  s.textContent = css;
  document.head.appendChild(s);
})();
`

/** Reports to the app: ready once the component has rendered and styles have settled, or the error. */
const REPORT = `
window.__modexoSent = false;
window.__modexoReport = function (type, message) {
  if (window.__modexoSent) return;
  window.__modexoSent = true;
  parent.postMessage({ modexoLive: type, message: message ? String(message).slice(0, 400) : "" }, "*");
};
window.addEventListener("keydown", function (e) { if (e.key === "Escape") parent.postMessage({ modexoLive: "escape" }, "*"); });
window.addEventListener("error", function (e) { window.__modexoReport("error", e.message || "The component crashed."); });
window.addEventListener("unhandledrejection", function (e) { window.__modexoReport("error", (e.reason && e.reason.message) || e.reason || "The component crashed."); });
`

const BOOT = `
const fail = (e) => window.__modexoReport("error", (e && e.message) || e);
try {
  const [React, { createRoot }, M] = await Promise.all([import("react"), import("react-dom/client"), import("modexo-entry")]);
  const order = JSON.parse(document.getElementById("modexo-order").textContent);
  const ok = (v) => typeof v === "function" || (v && typeof v === "object" && v.$$typeof);
  const pick = () => {
    if (ok(M.default)) return ["default", M.default];
    const named = Object.keys(M).filter((k) => /^[A-Z]/.test(k) && ok(M[k]));
    const k = named.find((k) => /demo|example|usage|preview/i.test(k)) ?? order.find((k) => named.includes(k)) ?? named[0];
    return [k, M[k]];
  };
  const [key, C] = pick();
  if (!C) throw new Error("No component is exported from the saved code.");
  const name = key === "default" ? C.displayName || C.name || "The component" : key;
  class Boundary extends React.Component {
    constructor(p) { super(p); this.state = { error: null }; }
    static getDerivedStateFromError(error) { return { error }; }
    componentDidCatch(error) { fail(error); }
    render() { return this.state.error ? null : this.props.children; }
  }
  createRoot(document.getElementById("root")).render(React.createElement(Boundary, null, React.createElement(C)));
  // Some components draw nothing without props or children, like a group with no items. Say so rather than show a blank stage.
  const clear = (c) => !c || c === "transparent" || /[,/]\\s*0\\)$/.test(c);
  const shows = () => [...document.body.querySelectorAll("*")].some((el) => {
    if (/^(script|style)$/i.test(el.tagName)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (/^(img|svg|canvas|video|iframe|input|textarea|select|button|picture)$/i.test(el.tagName)) return true;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden") return false;
    if (!clear(s.backgroundColor) || s.backgroundImage !== "none" || s.boxShadow !== "none") return true;
    if (["Top", "Right", "Bottom", "Left"].some((d) => parseFloat(s["border" + d + "Width"]) > 0 && !clear(s["border" + d + "Color"]))) return true;
    return [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  });
  // A full-bleed component, like a background, fills the stage edge to edge.
  const bleed = () => {
    const el = document.getElementById("root").firstElementChild;
    const r = el && el.getBoundingClientRect();
    if (r && r.width >= innerWidth - 49 && r.height >= innerHeight - 49) document.body.style.padding = "0";
  };
  const settle = (wait, last) => setTimeout(() => {
    bleed();
    if (shows()) return window.__modexoReport("ready");
    if (!last) return settle(900, true);
    window.__modexoReport("error", name + " ran but shows nothing on its own. The saved code has no demo to give it content, so add the page's usage example to see it work.");
  }, wait);
  settle(300, false);
} catch (e) { fail(e); }
`

function page({ imports, css, configs, dark, order }: { imports: Record<string, string>; css: string[]; configs: string[]; dark: boolean; order: string[] }) {
  return `<!doctype html>
<html class="${dark ? 'dark' : ''}" style="color-scheme: ${dark ? 'dark' : 'light'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>${REPORT}</script>
<script type="importmap">${json({ imports })}</script>
<style type="text/tailwindcss">${TOKENS}
${css.map(cleanCss).join('\n')}</style>
<script type="application/json" id="modexo-configs">${json(configs)}</script>
<script type="application/json" id="modexo-order">${json(order)}</script>
<script>${CONFIG_SCRIPT}</script>
<script src="${TAILWIND}" onerror="window.__modexoReport('error', 'Tailwind did not load. Check your connection.')"></script>
</head>
<body><div id="root"></div>
<script type="module">${BOOT}</script>
</body>
</html>`
}

/** A saved HTML page, with any saved CSS and scripts added. */
function htmlPage(html: string, css: string[], files: CodeFile[], dark: boolean) {
  const js = files.filter((f) => extOf(f.name) === 'js' || (!f.name && f.lang === 'javascript')).map((f) => f.content)
  const head = `<script>${REPORT}window.addEventListener("load", function () { setTimeout(function () { window.__modexoReport("ready"); }, 150); });</script>
<style>${css.join('\n')}</style>`
  const tail = js.map((c) => `<script>${c.replace(/<\/script/gi, '<\\/script')}</script>`).join('\n')
  const full = /<html[\s>]/i.test(html)
  if (full) {
    const withHead = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => `${h}${head}`) : html.replace(/<html[^>]*>/i, (h) => `${h}<head>${head}</head>`)
    return /<\/body>/i.test(withHead) ? withHead.replace(/<\/body>/i, `${tail}</body>`) : withHead + tail
  }
  return `<!doctype html><html style="color-scheme: ${dark ? 'dark' : 'light'}"><head><meta charset="utf-8">${head}
<style>body { margin: 0; min-height: 100vh; display: grid; place-items: center; }</style></head><body>${html}${tail}</body></html>`
}
