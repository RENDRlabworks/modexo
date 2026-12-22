import { NOTHING, STARTERS } from './categories'

/**
 * Guesses about something being saved, from its name, link and code. They only ever fill a field the person sees
 * before saving. Shared with the browser extension.
 */

const words = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_./]+/g, ' ')
    .toLowerCase()
    .trim()

function pathOf(url: string) {
  try {
    return decodeURIComponent(new URL(url.startsWith('http') ? url : `https://${url}`).pathname)
  } catch {
    return ''
  }
}

interface Clues {
  name: string
  sourceUrl: string
  tags?: string[]
  files?: { name: string; content?: string }[]
}

/** The words of a person's own category as they might appear in a name: "Logo walls" finds "logo wall". */
function wordsOf(name: string) {
  const w = words(name)
    .replace(/[^\p{L}\p{N} ]+/gu, '')
    .replace(/ +/g, ' ')
    .trim()
    .replace(/s$/, '')
  return w ? new RegExp(`\\b${w}s?\\b`, 'u') : NOTHING
}

/**
 * A category for something about to be saved, from the words in its name, link, files and tags, or '' when none
 * fit. Someone whose categories are all their own only gets those back.
 */
export function guessCategory(from: Clues, known: string[] = []): string {
  const sources: [string, number][] = [
    [words(from.name), 4],
    [words((from.files ?? []).map((f) => f.name.replace(/\.\w+$/, '')).join(' ')), 3],
    [words(pathOf(from.sourceUrl)).split(' ').slice(-4).join(' '), 3],
    [words((from.tags ?? []).join(' ')), 2],
  ]
  const isStarter = (name: string) => STARTERS.some((s) => s.name === name)
  const own = known.filter((k) => !isStarter(k)).map((name) => ({ name, words: wordsOf(name) }))
  const options = known.length && own.length === known.length ? own : [...own, ...STARTERS]
  let best = ''
  let top = 0
  options.forEach((o, i) => {
    let score = 0
    for (const [text, weight] of sources) if (text && o.words.test(text)) score += weight
    // On a tie, the more specific word wins: "pricing card" is pricing, "card" alone is a card.
    if (score) score += (known.includes(o.name) ? 0.5 : 0) + specificity(o.name) + (options.length - i) / 1000
    if (score > top) {
      best = o.name
      top = score
    }
  })
  return best
}

/** Shapes that show up in the names of other things ("pricing card", "hero section", "newsletter footer") count for less. */
const BROAD = new Set(['Cards', 'Sections', 'Text effects', 'Backgrounds', 'Forms', 'Icons', '3D'])
const specificity = (name: string) => (BROAD.has(name) ? 0 : 1)

const GENERIC = new Set([
  'index', 'page', 'layout', 'component', 'components', 'utils', 'util', 'lib', 'styles', 'style', 'main', 'app', 'demo',
  'example', 'examples', 'preview', 'docs', 'ui', 'default', 'globals', 'global', 'tailwind config', 'readme', 'install',
])
/** The first thing in a file that is named the way components are. */
const COMPONENT = /\b(?:function|const|class)\s+([A-Z][a-z]\w*)/
/** Path words social sites put before a post's id. */
const POSTS = /^(shots?|posts?|status|p|reel|watch|video|item|detail|view)$/

const sentence = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : '')
function readable(s: string) {
  // Dribbble and the like put the post's number first: "24681012-Fintech-dashboard".
  const t = words(s)
    .replace(/\s+/g, ' ')
    .replace(/^\d{4,} /, '')
  return t && t.length <= 60 && !GENERIC.has(t) && !POSTS.test(t) && !/\d{3,}/.test(t) && /[a-z]{3}/.test(t) ? sentence(t) : ''
}

/** A name from a code file ("glow-button.tsx") or the link's last part ("/components/background-beams"). */
export function guessName(from: Pick<Clues, 'sourceUrl' | 'files'>): string {
  for (const f of from.files ?? []) {
    const name = readable(f.name.replace(/\.[\w.]+$/, ''))
    if (name) return name
  }
  const page = readable(pathOf(from.sourceUrl).split('/').filter(Boolean).pop() ?? '')
  if (page) return page
  for (const f of from.files ?? []) {
    const own = COMPONENT.exec(f.content ?? '')
    if (own) return readable(own[1])
  }
  return ''
}

/** "Button | Acme UI" in its parts. */
export const titleParts = (title: string) => title.split(/\s+[|\u00b7\u2022\u2013\u2014-]\s+/).map((t) => t.trim())

/** Page titles often carry the site's name: "Button | Acme UI" becomes "Button". */
export function cleanTitle(title: string) {
  const [first] = titleParts(title)
  return first.length > 1 && first.length < 80 ? first : title.trim().slice(0, 80)
}

/** Signs of code rather than a sentence: braces, tags, arrows, lines ending in a semicolon, or an install command. */
const CODE_SIGNS = [/[{}]/, /<\/?[a-z][^<>]*>/i, /=>/, /;\s*$/m, /^\s*(import|export|const|npx|npm|pnpm|yarn|bunx?) \S/m]
export const looksLikeCode = (text: string) => text.trim().length > 12 && CODE_SIGNS.some((re) => re.test(text))
