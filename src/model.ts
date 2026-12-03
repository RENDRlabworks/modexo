import type { CodeFile, Entry, Project, ProjectItem, Reference } from './types'
import { isComponentType, isLicense } from './taxonomy'

/**
 * Entries reach the app from IndexedDB, sync and backup files, any of which may hold the
 * version 1 shape (a single `code` string). These helpers turn whatever arrives into the
 * current shape without bumping updatedAt, so migrating never looks like an edit.
 */

type Raw = Record<string, unknown>

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

export function normalizeFiles(raw: Raw): CodeFile[] {
  if (Array.isArray(raw.files)) {
    return raw.files
      .filter((f): f is Raw => !!f && typeof f === 'object')
      .map((f) => ({ name: str(f.name), lang: str(f.lang), content: str(f.content) }))
      .filter((f) => f.content.trim() || f.name.trim())
  }
  const legacy = str(raw.code)
  return legacy.trim() ? [{ name: '', lang: str(raw.codeLang), content: legacy }] : []
}

function normalizeReference(v: unknown): Reference | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Raw
  const html = str(r.html)
  const css = str(r.css)
  return html || css ? { html, css } : null
}

/** Everything except media blobs, upgraded to the current shape. */
export function normalizeEntryMeta(raw: Raw) {
  const updatedAt = num(raw.updatedAt) || Date.now()
  return {
    id: String(raw.id ?? ''),
    createdAt: num(raw.createdAt) || updatedAt,
    updatedAt,
    name: str(raw.name),
    sourceUrl: str(raw.sourceUrl),
    tags: strList(raw.tags),
    files: normalizeFiles(raw),
    dependencies: strList(raw.dependencies),
    installCommand: str(raw.installCommand),
    license: isLicense(raw.license) ? raw.license : 'unknown',
    type: isComponentType(raw.type) ? raw.type : '',
    tech: strList(raw.tech),
    reference: normalizeReference(raw.reference),
    prompts: strList(raw.prompts),
    imageW: num(raw.imageW) || 1,
    imageH: num(raw.imageH) || 1,
    clipW: num(raw.clipW),
    clipH: num(raw.clipH),
    clipDuration: num(raw.clipDuration),
  } satisfies Partial<Entry>
}

/** Upgrades an entry read from IndexedDB, keeping its blobs and sync bookkeeping. */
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

/** All code in an entry as one string, for search. */
export const codeText = (e: Pick<Entry, 'files'>) => e.files.map((f) => f.content).join('\n')
