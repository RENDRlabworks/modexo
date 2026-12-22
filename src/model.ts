import type { CodeFile, Entry, Project, ProjectItem } from './types'
import { categoryFromStored, categoryToStored } from './categories'

/**
 * Between storage and the app. Entries come from IndexedDB, sync, backup files and the library folder, written by
 * any version of Modexo. `normalizeEntry` turns whatever arrives into the current shape, and `entryRecord` writes
 * it back out in the one stored form every version can read. Reading never bumps updatedAt, so an upgrade never
 * looks like an edit.
 *
 * The stored form predates categories and notes: a category is in `type` and notes are in `prompts`. Install
 * commands, dependencies and copied page HTML and CSS used to have fields of their own and are read as files.
 */

type Raw = Record<string, unknown>

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** What the HTML and CSS copied from a page are called. */
export const PAGE_HTML = 'page.html'
export const PAGE_CSS = 'page.css'

/** The install command, with a line for any package it doesn't already name. */
function installLines(raw: Raw) {
  const command = str(raw.installCommand).trim()
  const named = new Set(command.split(/\s+/).map((w) => w.replace(/(.)@[\w.^~-]+$/, '$1')))
  const rest = strList(raw.dependencies).filter((d) => d.trim() && !named.has(d))
  return [command, rest.length ? `npm i ${rest.join(' ')}` : ''].filter(Boolean).join('\n')
}

/** Everything code-like on an entry or a capture, as files. */
export function normalizeFiles(raw: Raw): CodeFile[] {
  const files = Array.isArray(raw.files)
    ? raw.files
        .filter((f): f is Raw => !!f && typeof f === 'object')
        .map((f) => ({ name: str(f.name), lang: str(f.lang), content: str(f.content) }))
        .filter((f) => f.content.trim() || f.name.trim())
    : str(raw.code).trim()
      ? [{ name: '', lang: str(raw.codeLang), content: str(raw.code) }]
      : []
  const add = (name: string, lang: string, content: string) => {
    if (content.trim()) files.push({ name, lang, content })
  }
  add('install.sh', 'bash', installLines(raw))
  const page = (raw.reference ?? {}) as Raw
  add(PAGE_HTML, 'xml', str(page.html))
  add(PAGE_CSS, 'css', str(page.css))
  return files
}

/** Everything except media blobs, in the current shape. */
export function normalizeEntryMeta(raw: Raw) {
  const updatedAt = num(raw.updatedAt) || Date.now()
  return {
    id: String(raw.id ?? ''),
    createdAt: num(raw.createdAt) || updatedAt,
    updatedAt,
    name: str(raw.name),
    category: categoryFromStored(str(raw.type)),
    sourceUrl: str(raw.sourceUrl),
    tags: strList(raw.tags),
    notes: strList(raw.prompts)
      .map((p) => p.trim())
      .filter(Boolean)
      .join('\n\n'),
    files: normalizeFiles(raw),
    tech: strList(raw.tech),
    license: str(raw.license) || 'unknown',
    imageW: num(raw.imageW) || 1,
    imageH: num(raw.imageH) || 1,
    clipW: num(raw.clipW),
    clipH: num(raw.clipH),
    clipDuration: num(raw.clipDuration),
  } satisfies Partial<Entry>
}

/** An entry read from IndexedDB, with its blobs and sync bookkeeping. */
export function normalizeEntry(raw: Raw): Entry {
  return {
    ...normalizeEntryMeta(raw),
    image: raw.image as Blob,
    thumb: raw.thumb as Blob,
    clip: raw.clip instanceof Blob ? raw.clip : null,
    imagePath: str(raw.imagePath),
    thumbPath: str(raw.thumbPath),
    clipPath: str(raw.clipPath),
    syncedAt: typeof raw.syncedAt === 'number' ? raw.syncedAt : undefined,
  }
}

/** The sync server keeps no more than this of each item in the list notes are stored in. */
const NOTE_MAX = 50_000

/** Notes as the stored list: one item, or several split between paragraphs when they are very long. */
function packNotes(notes: string): string[] {
  const out: string[] = []
  for (const part of notes.trim().split('\n\n')) {
    const last = out[out.length - 1]
    if (last !== undefined && last.length + part.length + 2 <= NOTE_MAX) out[out.length - 1] = `${last}\n\n${part}`
    else out.push(part)
  }
  return out.filter((p) => p.trim())
}

/** The stored form of everything but media: the same in IndexedDB, sync, backups and the library folder. */
export function entryRecord(e: Entry) {
  return {
    id: e.id,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    name: e.name,
    sourceUrl: e.sourceUrl,
    type: categoryToStored(e.category),
    tags: e.tags,
    prompts: packNotes(e.notes),
    files: e.files,
    tech: e.tech,
    license: e.license,
    imageW: e.imageW,
    imageH: e.imageH,
    clipW: e.clipW,
    clipH: e.clipH,
    clipDuration: e.clipDuration,
  }
}

function normalizeItems(v: unknown): ProjectItem[] {
  if (!Array.isArray(v)) return []
  const seen = new Set<string>()
  const out: ProjectItem[] = []
  for (const it of v) {
    if (!it || typeof it !== 'object') continue
    const r = it as Raw
    const entryId = str(r.entryId)
    if (!entryId || seen.has(entryId)) continue
    seen.add(entryId)
    out.push({ entryId, note: str(r.note), addedAt: num(r.addedAt) })
  }
  return out
}

export function normalizeProject(raw: Raw): Project {
  const updatedAt = num(raw.updatedAt) || Date.now()
  return {
    id: String(raw.id ?? ''),
    createdAt: num(raw.createdAt) || updatedAt,
    updatedAt,
    name: str(raw.name),
    link: str(raw.link),
    notes: str(raw.notes),
    items: normalizeItems(raw.items),
    syncedAt: typeof raw.syncedAt === 'number' ? raw.syncedAt : undefined,
  }
}
