import type { Entry } from './types'
import { domainOf } from './media'
import { licenseLabel, typeLabel } from './taxonomy'

/**
 * Full-text search over the library. A query is a list of terms that must all hold:
 *
 *   glow button          words, matched anywhere (name, tags, source, code, prompts...)
 *   "exact phrase"       a phrase, matched as typed
 *   -marquee             leave out entries that match
 *   #hero  tag:hero      a tag
 *   type:hero            a component type (id or label)
 *   tech:gsap            a tech value
 *   from:aceternity      the source domain or link
 *   code:useScroll       only inside code files
 *   prompt:glass         only inside prompts
 *   license:mit          a license
 *   has:clip             has a clip, code, prompts, reference, install or type
 *
 * Results are ranked: a word in the name counts most, then type, tech and tags, then the
 * source, then code and prompts. Each result also says where its words matched, so a card
 * can explain a hit that isn't visible on it (a word found only in a code file, say).
 */

export type HitWhere = 'file' | 'prompt' | 'reference' | 'deps'

export interface Hit {
  where: HitWhere
  /** File index for 'file', prompt index for 'prompt'. */
  index: number
  /** Short label for the place, like "button.tsx" or "Prompt 2". */
  label: string
  /** The matching line, trimmed around the match. */
  snippet: string
  /** The text that matched, for highlighting the snippet. */
  term: string
}

export interface Result {
  score: number
  hit: Hit | null
}

const FIELDS = ['tag', 'type', 'tech', 'from', 'code', 'prompt', 'license', 'has', 'name', 'dep'] as const
type Field = (typeof FIELDS)[number]
const ALIASES: Record<string, Field> = {
  tags: 'tag',
  site: 'from',
  source: 'from',
  url: 'from',
  prompts: 'prompt',
  deps: 'dep',
  dependency: 'dep',
}

export interface Term {
  text: string
  field: Field | null
  neg: boolean
}

export interface Query {
  terms: Term[]
  /** True when some term searches free text, so results should be ranked. */
  ranked: boolean
}

const asField = (s: string): Field | null => {
  const k = s.toLowerCase()
  return (FIELDS as readonly string[]).includes(k) ? (k as Field) : (ALIASES[k] ?? null)
}

export function parseQuery(input: string): Query {
  const terms: Term[] = []
  // A term is an optional -, an optional field:, then a "quoted phrase" or a bare word.
  const re = /(-?)(?:([a-z]+):)?(?:"([^"]*)"?|(\S+))/gi
  for (const m of input.matchAll(re)) {
    const neg = m[1] === '-'
    let field = m[2] ? asField(m[2]) : null
    let text = (m[3] ?? m[4] ?? '').trim()
    // A field still being typed ("type:") holds nothing yet.
    if (!m[2] && /^[a-z]+:$/i.test(text) && asField(text.slice(0, -1))) continue
    // An unknown prefix like "http:" or "foo:" is part of the word.
    if (m[2] && !field) text = `${m[2]}:${text}`
    if (!field && !m[3] && text.startsWith('#') && text.length > 1) {
      field = 'tag'
      text = text.slice(1)
    }
    text = text.toLowerCase()
    if (!text) continue
    terms.push({ text, field, neg })
  }
  return { terms, ranked: terms.some((t) => !t.neg && (t.field === null || t.field === 'code' || t.field === 'prompt')) }
}

/** Lower-cased search text for one entry, built once per entry object. */
interface Index {
  name: string
  tags: string[]
  type: string
  tech: string[]
  domain: string
  url: string
  deps: string[]
  install: string
  license: string
  fileNames: string[]
  files: string[]
  prompts: string[]
  reference: string
}

const cache = new WeakMap<Entry, Index>()

function indexOf(e: Entry): Index {
  let ix = cache.get(e)
  if (!ix) {
    ix = {
      name: e.name.toLowerCase(),
      tags: e.tags.map((t) => t.toLowerCase()),
      type: e.type ? `${e.type} ${typeLabel(e.type)}`.toLowerCase() : '',
      tech: e.tech.map((t) => t.toLowerCase()),
      domain: domainOf(e.sourceUrl).toLowerCase(),
      url: e.sourceUrl.toLowerCase(),
      deps: e.dependencies.map((d) => d.toLowerCase()),
      install: e.installCommand.toLowerCase(),
      license: `${e.license} ${licenseLabel(e.license)}`.toLowerCase(),
      fileNames: e.files.map((f) => f.name.toLowerCase()),
      files: e.files.map((f) => f.content.toLowerCase()),
      prompts: e.prompts.map((p) => p.toLowerCase()),
      reference: e.reference ? `${e.reference.html}\n${e.reference.css}`.toLowerCase() : '',
    }
    cache.set(e, ix)
  }
  return ix
}

const has = (e: Entry, what: string) => {
  switch (what) {
    case 'clip':
    case 'video':
      return !!e.clip
    case 'code':
    case 'file':
    case 'files':
      return e.files.length > 0
    case 'prompt':
    case 'prompts':
      return e.prompts.length > 0
    case 'reference':
    case 'ref':
      return !!e.reference
    case 'install':
    case 'deps':
      return !!e.installCommand || e.dependencies.length > 0
    case 'type':
      return !!e.type
    case 'tech':
      return e.tech.length > 0
    case 'tags':
    case 'tag':
      return e.tags.length > 0
    case 'link':
    case 'source':
      return !!e.sourceUrl
    default:
      return false
  }
}

const anyIncludes = (list: string[], t: string) => list.some((x) => x.includes(t))

/** The line holding the match, cut to about `width` characters around it. */
export function snippetAt(text: string, at: number, len: number, width = 72) {
  const start = text.lastIndexOf('\n', at) + 1
  const endNl = text.indexOf('\n', at)
  const end = endNl === -1 ? text.length : endNl
  let line = text.slice(start, end)
  let pos = at - start
  // Drop leading indentation so the snippet starts with the code.
  const indent = line.length - line.trimStart().length
  line = line.slice(indent)
  pos -= indent
  // Cards can be narrow, so the match sits near the start with only a little lead-in.
  const from = pos > 24 ? pos - 16 : 0
  const to = Math.max(from + width, pos + len)
  return `${from > 0 ? '…' : ''}${line.slice(from, to).trim()}${to < line.length ? '…' : ''}`
}

/** Finds the term in the entry's hidden text (code, prompts...) for the card hint. */
function locate(e: Entry, ix: Index, t: string, scope: 'all' | 'code' | 'prompt'): Hit | null {
  if (scope !== 'prompt') {
    for (let i = 0; i < ix.files.length; i++) {
      const at = ix.files[i].indexOf(t)
      if (at !== -1) {
        return {
          where: 'file',
          index: i,
          label: e.files[i].name || (e.files.length > 1 ? `File ${i + 1}` : 'Code'),
          snippet: snippetAt(e.files[i].content, at, t.length),
          term: t,
        }
      }
    }
    for (let i = 0; i < ix.fileNames.length; i++) {
      if (ix.fileNames[i].includes(t)) {
        return { where: 'file', index: i, label: e.files[i].name, snippet: '', term: t }
      }
    }
  }
  if (scope !== 'code') {
    for (let i = 0; i < ix.prompts.length; i++) {
      const at = ix.prompts[i].indexOf(t)
      if (at !== -1) {
        return {
          where: 'prompt',
          index: i,
          label: e.prompts.length > 1 ? `Prompt ${i + 1}` : 'Prompt',
          snippet: snippetAt(e.prompts[i], at, t.length),
          term: t,
        }
      }
    }
  }
  if (scope === 'all') {
    if (e.reference) {
      const text = `${e.reference.html}\n${e.reference.css}`
      const at = ix.reference.indexOf(t)
      if (at !== -1) return { where: 'reference', index: 0, label: 'Reference', snippet: snippetAt(text, at, t.length), term: t }
    }
    const dep = e.dependencies.find((d) => d.toLowerCase().includes(t))
    if (dep || ix.install.includes(t)) {
      return { where: 'deps', index: 0, label: 'Install', snippet: dep ?? e.installCommand, term: t }
    }
  }
  return null
}

const wordStart = (s: string, t: string) => s.startsWith(t) || s.includes(` ${t}`) || s.includes(`-${t}`)

/** Score for one free-text word, or 0 when it matches nowhere. */
function scoreWord(ix: Index, t: string) {
  let s = 0
  if (ix.name.includes(t)) s += ix.name === t ? 40 : wordStart(ix.name, t) ? 24 : 14
  if (ix.tags.some((x) => x === t)) s += 12
  else if (anyIncludes(ix.tags, t)) s += 7
  if (ix.type.includes(t)) s += 10
  if (ix.tech.some((x) => x === t)) s += 10
  else if (anyIncludes(ix.tech, t)) s += 6
  if (ix.domain.includes(t)) s += 8
  else if (ix.url.includes(t)) s += 3
  if (anyIncludes(ix.deps, t) || ix.install.includes(t)) s += 5
  if (anyIncludes(ix.fileNames, t)) s += 5
  if (anyIncludes(ix.prompts, t)) s += 3
  if (anyIncludes(ix.files, t)) s += 2
  if (ix.reference.includes(t)) s += 1
  return s
}

/** Words that only show up in text the card doesn't show need a hint on the card. */
const visibleOnCard = (ix: Index, t: string) =>
  ix.name.includes(t) ||
  ix.type.includes(t) ||
  ix.domain.includes(t) ||
  anyIncludes(ix.tags, t) ||
  anyIncludes(ix.tech, t) ||
  ix.url.includes(t) ||
  ix.license.includes(t)

function fieldMatches(e: Entry, ix: Index, t: Term): boolean {
  const x = t.text
  switch (t.field) {
    case 'tag':
      return ix.tags.some((v) => v === x) || (x.length > 2 && anyIncludes(ix.tags, x))
    case 'type':
      return ix.type.includes(x)
    case 'tech':
      return anyIncludes(ix.tech, x)
    case 'from':
      return ix.domain.includes(x) || ix.url.includes(x)
    case 'code':
      return anyIncludes(ix.files, x) || anyIncludes(ix.fileNames, x)
    case 'prompt':
      return anyIncludes(ix.prompts, x)
    case 'license':
      return ix.license.includes(x)
    case 'has':
      return has(e, x)
    case 'name':
      return ix.name.includes(x)
    case 'dep':
      return anyIncludes(ix.deps, x) || ix.install.includes(x)
    default:
      return scoreWord(ix, x) > 0
  }
}

/** Scores an entry against a parsed query; null when it doesn't match. */
export function search(e: Entry, q: Query): Result | null {
  if (!q.terms.length) return { score: 0, hit: null }
  const ix = indexOf(e)
  let score = 0
  let hit: Hit | null = null
  for (const t of q.terms) {
    const ok = fieldMatches(e, ix, t)
    if (t.neg) {
      if (ok) return null
      continue
    }
    if (!ok) return null
    if (t.field === null) {
      score += scoreWord(ix, t.text)
      if (!hit && !visibleOnCard(ix, t.text)) hit = locate(e, ix, t.text, 'all')
    } else if (t.field === 'code' || t.field === 'prompt') {
      score += 2
      if (!hit) hit = locate(e, ix, t.text, t.field)
    } else {
      score += 1
    }
  }
  return { score, hit }
}
