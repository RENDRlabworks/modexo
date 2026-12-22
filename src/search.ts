import type { Entry } from './types'
import { domainOf } from './media'

/**
 * Search. Every word typed has to appear somewhere on a component: its name, category, tags, notes, link or code.
 * A word starting with # only looks at tags. Matches in the name count most, then category and tags, then the
 * rest, so the component someone has in mind comes first.
 */

export interface Query {
  words: string[]
  tags: string[]
}

export function parseQuery(input: string): Query {
  const q: Query = { words: [], tags: [] }
  for (const w of input.toLowerCase().split(/\s+/)) {
    if (w.length > 1 && w.startsWith('#')) q.tags.push(w.slice(1))
    else if (w && w !== '#') q.words.push(w)
  }
  return q
}

export const isSearching = (q: Query) => q.words.length > 0 || q.tags.length > 0

/** Lower-cased text for one entry, built once per entry object. */
interface Index {
  name: string
  category: string
  tags: string[]
  domain: string
  url: string
  notes: string
  tech: string
  fileNames: string
  code: string[]
}

const cache = new WeakMap<Entry, Index>()

function indexOf(e: Entry): Index {
  let ix = cache.get(e)
  if (!ix) {
    ix = {
      name: e.name.toLowerCase(),
      category: e.category.toLowerCase(),
      tags: e.tags.map((t) => t.toLowerCase()),
      domain: domainOf(e.sourceUrl).toLowerCase(),
      url: e.sourceUrl.toLowerCase(),
      notes: e.notes.toLowerCase(),
      tech: e.tech.join(' ').toLowerCase(),
      fileNames: e.files.map((f) => f.name.toLowerCase()).join(' '),
      code: e.files.map((f) => f.content.toLowerCase()),
    }
    cache.set(e, ix)
  }
  return ix
}

const startsWord = (s: string, w: string) => s.startsWith(w) || s.includes(` ${w}`) || s.includes(`-${w}`)

/** How well one word fits, or 0 when it appears nowhere. */
function scoreWord(ix: Index, w: string) {
  let s = 0
  if (ix.name.includes(w)) s += ix.name === w ? 40 : startsWord(ix.name, w) ? 24 : 14
  if (ix.category.includes(w)) s += 10
  if (ix.tags.includes(w)) s += 12
  else if (ix.tags.some((t) => t.includes(w))) s += 7
  if (ix.domain.includes(w)) s += 8
  else if (ix.url.includes(w)) s += 3
  if (ix.notes.includes(w)) s += 5
  if (ix.fileNames.includes(w)) s += 5
  if (ix.tech.includes(w)) s += 5
  if (ix.code.some((c) => c.includes(w))) s += 2
  return s
}

/** How well a component fits the search, or 0 when it doesn't. */
export function score(e: Entry, q: Query): number {
  const ix = indexOf(e)
  let total = 1
  for (const t of q.tags) if (!ix.tags.some((x) => x.includes(t))) return 0
  for (const w of q.words) {
    const s = scoreWord(ix, w)
    if (!s) return 0
    total += s
  }
  return total
}
