import type { CodeFile, Reference } from './types'
import { COMPONENT_TYPES, type ComponentType, type License } from './taxonomy'

/**
 * Rule-based auto-fill. Always on and free: it reads the code, the link and the name already
 * on an entry and suggests the details it can back up. Nothing here guesses from the picture;
 * that is what the AI fill (ai.ts) is for.
 */

export interface FillInput {
  name: string
  sourceUrl: string
  tags: string[]
  files: CodeFile[]
  dependencies: string[]
  installCommand: string
  reference: Reference | null
}

export interface RuleFill {
  name: string
  type: ComponentType | ''
  tech: string[]
  dependencies: string[]
  license: License | ''
}

// ---------------------------------------------------------------- imports and packages

const IMPORT_RE = [
  /\bimport\s+(?:type\s+)?(?:[\w*{}\s,$]+\s+from\s+)?["']([^"']+)["']/g,
  /\bexport\s+(?:\*|\{[^}]*\})\s+from\s+["']([^"']+)["']/g,
  /\brequire\(\s*["']([^"']+)["']\s*\)/g,
  /\bimport\(\s*["']([^"']+)["']\s*\)/g,
]

const NODE_BUILTINS = new Set(['fs', 'path', 'url', 'os', 'crypto', 'util', 'events', 'stream', 'http', 'https', 'child_process'])

/** Every module a file set imports, as written. */
export function importsOf(files: CodeFile[]): string[] {
  const out = new Set<string>()
  for (const f of files) {
    for (const re of IMPORT_RE) {
      for (const m of f.content.matchAll(re)) out.add(m[1])
    }
  }
  return [...out]
}

/** The npm package a module specifier belongs to, or '' for local paths and built-ins. */
export function packageOf(spec: string): string {
  if (!spec || spec.startsWith('.') || spec.startsWith('/') || spec.startsWith('@/') || spec.startsWith('~/')) return ''
  if (spec.startsWith('node:') || spec.startsWith('#') || /^https?:/.test(spec)) return ''
  const parts = spec.split('/')
  const pkg = spec.startsWith('@') ? (parts.length > 1 ? `${parts[0]}/${parts[1]}` : '') : parts[0]
  if (!pkg || NODE_BUILTINS.has(pkg) || pkg.startsWith('$')) return ''
  return pkg
}

/** Packages that every React or Next project already has, so they don't belong in an install list. */
const ALWAYS_THERE = new Set(['react', 'react-dom', 'next', 'vue', 'svelte', '@types/react'])

export function dependenciesFromCode(files: CodeFile[]): string[] {
  const out = new Set<string>()
  for (const spec of importsOf(files)) {
    const pkg = packageOf(spec)
    if (pkg && !ALWAYS_THERE.has(pkg)) out.add(pkg)
  }
  return [...out]
}

// ---------------------------------------------------------------- tech

const SCRIPT_EXT = /\.(m?[jt]sx?|vue|svelte|astro)$/i
const STYLE_EXT = /\.(css|scss|sass|less|html?)$/i
const SCRIPT_LANGS = new Set(['javascript', 'typescript', 'jsx', 'tsx', 'xml', 'vue', 'svelte'])

/** Tailwind utilities that rarely appear as plain class names. */
const TAILWIND_RE =
  /(?:^|[\s"'`])(?:-?(?:m|p)[trblxy]?-\d|flex-(?:col|row|1)|items-(?:center|start|end)|justify-(?:center|between|end)|gap-\d|rounded(?:-(?:sm|md|lg|xl|2xl|3xl|full))?|text-(?:xs|sm|base|lg|[2-9]?xl)|(?:bg|text|border|from|to|via)-(?:[a-z]+)-\d{2,3}|w-(?:full|\d+)|h-(?:full|screen|\d+)|inset-0|absolute|relative|z-\d+|backdrop-blur|shadow-(?:sm|md|lg|xl|2xl)|(?:sm|md|lg|xl):[a-z-]+|dark:[a-z-]+|hover:[a-z-]+)(?=[\s"'`])/g

function tailwindish(text: string) {
  let n = 0
  for (const _ of text.matchAll(TAILWIND_RE)) if (++n >= 4) return true
  return false
}

export function detectTech(input: Pick<FillInput, 'files' | 'dependencies' | 'installCommand'>): string[] {
  const { files } = input
  const code = files.map((f) => f.content).join('\n')
  const names = files.map((f) => f.name.toLowerCase())
  const pkgs = new Set([...importsOf(files).map(packageOf), ...input.dependencies.map((d) => d.toLowerCase())])
  const specs = importsOf(files)
  const install = input.installCommand.toLowerCase()
  const has = (p: string) => pkgs.has(p)
  const tech: string[] = []
  const add = (t: string, when: boolean) => when && !tech.includes(t) && tech.push(t)

  const isVue = has('vue') || names.some((n) => n.endsWith('.vue')) || /<template[\s>][\s\S]*<script\b[^>]*setup/.test(code)
  const isSvelte = has('svelte') || names.some((n) => n.endsWith('.svelte'))
  const isReact =
    !isVue &&
    !isSvelte &&
    (has('react') || names.some((n) => /\.[jt]sx$/.test(n)) || /\bclassName=/.test(code) || /\buse(State|Effect|Ref)\(/.test(code))

  add('react', isReact)
  // "use client" alone is not enough: libraries add it for Next compatibility whatever the app uses.
  add('next.js', has('next'))
  add('vue', isVue)
  add('svelte', isSvelte)
  add(
    'tailwind',
    has('tailwindcss') || has('tailwind-merge') || /@tailwind\b|@apply\b|@import\s+["']tailwindcss/.test(code) || tailwindish(code),
  )
  add(
    'shadcn',
    /\bshadcn(-ui)?(@[\w.-]+)?\s+add\b/.test(install) || specs.some((s) => s.startsWith('@/components/ui/')),
  )
  add('radix', [...pkgs].some((p) => p.startsWith('@radix-ui/') || p === 'radix-ui'))
  add('motion', has('motion') || has('framer-motion'))
  add('gsap', has('gsap') || has('@gsap/react'))
  add('react three fiber', has('@react-three/fiber') || has('@react-three/drei'))
  add('three.js', has('three'))
  const glsl = /\bgl_(FragColor|Position|FragCoord)\b|precision\s+(high|medium|low)p\s+float/.test(code)
  add('webgl', has('ogl') || has('regl') || /getContext\(\s*["'](webgl2?|experimental-webgl)["']/.test(code) || (glsl && !has('three')))
  add('glsl', glsl)
  add('canvas', /getContext\(\s*["']2d["']/.test(code))
  add('svg', /strokeDash(array|offset)|stroke-dash(array|offset)|pathLength|<animate(Transform|Motion)?\b|<feTurbulence|<feDisplacementMap/.test(code))
  add('lottie', [...pkgs].some((p) => p.includes('lottie')))

  // Style files only, no script: a pure CSS component.
  const script = files.some((f) => SCRIPT_EXT.test(f.name) || SCRIPT_LANGS.has(f.lang) || /\b(function|const|import)\b/.test(f.content))
  const styles = files.some((f) => STYLE_EXT.test(f.name) || f.lang === 'css' || f.lang === 'scss' || /[.#][\w-]+\s*\{[^}]*:/.test(f.content))
  add('css only', files.length > 0 && styles && !script)
  return tech
}

// ---------------------------------------------------------------- type

/** Words that point at a component type, strongest first within each type. */
const TYPE_WORDS: [ComponentType, RegExp][] = [
  ['pricing', /\b(pricing|price|plans?|tiers?|subscription|billing)\b/],
  ['navigation', /\b(nav|navbar|navigation|header|top ?bar|breadcrumbs?|tabs?|sidebar)\b/],
  ['footer', /\bfooter\b/],
  ['hero', /\b(hero|landing|above the fold|splash)\b/],
  ['testimonial', /\b(testimonials?|reviews?|quotes?|social proof|wall of love)\b/],
  ['modal', /\b(modal|dialog|drawer|sheet|popup|lightbox|popover)\b/],
  ['tooltip', /\b(tooltips?|hover ?card)\b/],
  ['badge', /\b(badges?|pills?|chips?|tags?|labels?)\b/],
  ['button', /\b(buttons?|btn|cta)\b/],
  ['cursor', /\b(cursor|pointer|mouse trail|follow(er|ing) mouse)\b/],
  ['loader', /\b(loader|loading|spinner|skeleton|progress)\b/],
  ['carousel', /\b(carousel|slider|slideshow|marquee|ticker|swiper|infinite scroll(ing)? (logos|cards))\b/],
  ['gallery', /\b(gallery|bento|masonry|image grid|lightbox)\b/],
  ['chart', /\b(charts?|graphs?|sparklines?|bar chart|line chart|donut|analytics)\b/],
  ['form', /\b(forms?|inputs?|text ?field|search ?bar|select|checkbox|toggle|switch|otp|sign ?(in|up)|login|newsletter)\b/],
  ['menu', /\b(dock|menu|dropdown|command palette|context menu|fab)\b/],
  ['page-transition', /\b(page transitions?|route transitions?|view transitions?)\b/],
  ['scroll-effect', /\b(scroll|parallax|sticky|reveal on scroll|scrollytelling)\b/],
  ['3d', /\b(3d|three|webgl|globe|shader|r3f|tilt|perspective|isometric)\b/],
  ['text-effect', /\b(text|typewriter|typing|words?|letters?|headline|heading|title|scramble|gradient text|shimmer text|flip words|number ticker|counter)\b/],
  ['background', /\b(backgrounds?|bg|backdrop|beams?|aurora|grid pattern|dot pattern|particles|meteors|stars|noise|gradient mesh|spotlight|waves?|ripple|vortex)\b/],
  ['icon-animation', /\b(animated icons?|icon animation|lottie icons?)\b/],
  ['card', /\b(cards?|tiles?|feature cards?|product cards?)\b/],
  ['layout', /\b(sections?|layout|features?|faq|cta section|logo cloud|stats|team|contact)\b/],
]

function words(s: string) {
  return s
    .toLowerCase()
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_./]+/g, ' ')
}

function pathWords(url: string) {
  try {
    const u = new URL(url.startsWith('http') ? url : `https://${url}`)
    return words(decodeURIComponent(u.pathname))
  } catch {
    return ''
  }
}

/** Picks a type from the name, file names, link and tags. Earlier sources count more. */
export function guessType(input: Pick<FillInput, 'name' | 'files' | 'sourceUrl' | 'tags'>): ComponentType | '' {
  const sources = [
    { text: words(input.name), weight: 4 },
    { text: words(input.files.map((f) => f.name.replace(/\.\w+$/, '')).join(' ')), weight: 3 },
    { text: pathWords(input.sourceUrl).split(' ').slice(-4).join(' '), weight: 3 },
    { text: words(input.tags.join(' ')), weight: 2 },
  ]
  let best: ComponentType | '' = ''
  let bestScore = 0
  TYPE_WORDS.forEach(([type, re], i) => {
    let score = 0
    for (const s of sources) if (s.text && re.test(s.text)) score += s.weight
    // A small bonus for types listed first, which are the more specific ones.
    if (score) score += (TYPE_WORDS.length - i) / 100
    if (score > bestScore) {
      best = type
      bestScore = score
    }
  })
  return best
}

// ---------------------------------------------------------------- name and license

const GENERIC = new Set([
  'index', 'page', 'layout', 'component', 'components', 'utils', 'util', 'lib', 'styles', 'style', 'main', 'app',
  'demo', 'example', 'examples', 'preview', 'docs', 'ui', 'default', 'globals', 'global', 'tailwind config', 'readme',
])

function titleCase(s: string) {
  const t = s.trim().replace(/\s+/g, ' ')
  return t ? t[0].toUpperCase() + t.slice(1) : ''
}

/** A readable name from a code file name ("glow-button.tsx" becomes "Glow button"). */
export function nameFromFiles(files: CodeFile[]): string {
  for (const f of files) {
    const base = words(f.name.replace(/\.[\w.]+$/, '')).trim()
    if (base && !GENERIC.has(base) && base.length <= 40 && /[a-z]/.test(base)) return titleCase(base)
  }
  return ''
}

/** A readable name from the link's last path part, for docs pages like /components/background-beams. */
export function nameFromUrl(url: string): string {
  let last = ''
  try {
    const u = new URL(url.startsWith('http') ? url : `https://${url}`)
    last = decodeURIComponent(u.pathname).split('/').filter(Boolean).pop() ?? ''
  } catch {
    return ''
  }
  const base = words(last).trim()
  // Skip ids, hashes, generic segments and the paths social sites use for posts.
  if (!base || GENERIC.has(base) || /\d{3,}/.test(base) || base.length > 40 || !/[a-z]{3}/.test(base)) return ''
  if (/^(shots?|posts?|status|p|reel|watch|video|item|detail|view)$/.test(base)) return ''
  return titleCase(base)
}

export function guessLicense(files: CodeFile[]): License | '' {
  const head = files.map((f) => f.content.slice(0, 2000)).join('\n')
  if (/SPDX-License-Identifier:\s*MIT\b|\bMIT License\b|licensed under the MIT\b/i.test(head)) return 'mit'
  if (/SPDX-License-Identifier:\s*(Apache|BSD|ISC|GPL|LGPL|MPL)|Apache License|GNU (Lesser )?General Public License|\bISC License\b/i.test(head)) return 'open'
  return ''
}

// ---------------------------------------------------------------- all together

export function ruleFill(input: FillInput): RuleFill {
  const name = nameFromFiles(input.files) || nameFromUrl(input.sourceUrl)
  return {
    name,
    type: guessType({ ...input, name: input.name || name }),
    tech: detectTech(input),
    dependencies: dependenciesFromCode(input.files),
    license: guessLicense(input.files),
  }
}

/** Only the types the rules could name, for checking AI answers too. */
export const TYPE_IDS = COMPONENT_TYPES.map((t) => t.id)
