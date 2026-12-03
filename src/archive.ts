import type { Entry, Project } from './types'
import { normalizeEntryMeta, normalizeProject } from './model'

/**
 * Library file format (.modexo)
 *   8 bytes   magic "MODEXO" + 0x00 + version byte
 *   4 bytes   header length N (uint32, little endian)
 *   N bytes   UTF-8 JSON header
 *   ...       concatenated blob data; offsets in the header are relative to this point
 * Blobs are referenced by offset so export and import never load the whole library into memory.
 *
 * Version 2 adds projects to the header and the v2 entry fields. Version 1 files still import.
 */

const MAGIC = 'MODEXO'
const VERSION = 2

interface BlobRef {
  offset: number
  length: number
  type: string
}

type EntryMeta = Omit<Entry, 'image' | 'thumb' | 'clip' | 'syncedAt' | 'imagePath' | 'thumbPath' | 'clipPath'> & {
  image: BlobRef
  thumb: BlobRef
  clip: BlobRef | null
}

interface Header {
  app: 'modexo'
  version: number
  exportedAt: number
  entries: EntryMeta[]
  projects?: Omit<Project, 'syncedAt'>[]
}

export interface Library {
  entries: Entry[]
  projects: Project[]
}

/** Exports the given entries and projects. Project items pointing at entries not included are dropped. */
export function exportLibrary(entries: Entry[], projects: Project[] = []): Blob {
  const parts: Blob[] = []
  let offset = 0
  const add = (b: Blob): BlobRef => {
    const ref = { offset, length: b.size, type: b.type }
    parts.push(b)
    offset += b.size
    return ref
  }
  const metas: EntryMeta[] = entries.map(
    ({ syncedAt: _s, imagePath: _a, thumbPath: _b, clipPath: _c, ...e }) => ({
      ...e,
      image: add(e.image),
      thumb: add(e.thumb),
      clip: e.clip ? add(e.clip) : null,
    }),
  )
  const ids = new Set(entries.map((e) => e.id))
  const header: Header = {
    app: 'modexo',
    version: VERSION,
    exportedAt: Date.now(),
    entries: metas,
    projects: projects.map(({ syncedAt: _s, ...p }) => ({ ...p, items: p.items.filter((i) => ids.has(i.entryId)) })),
  }
  const json = new TextEncoder().encode(JSON.stringify(header))
  const prefix = new Uint8Array(12)
  for (let i = 0; i < MAGIC.length; i++) prefix[i] = MAGIC.charCodeAt(i)
  prefix[6] = 0
  prefix[7] = VERSION
  new DataView(prefix.buffer).setUint32(8, json.byteLength, true)
  return new Blob([prefix, json, ...parts], { type: 'application/octet-stream' })
}

const BAD_FILE = 'This is not a Modexo library file.'

export async function readLibrary(file: Blob): Promise<Library> {
  if (file.size < 12) throw new Error(BAD_FILE)
  const prefix = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const magic = String.fromCharCode(...prefix.slice(0, 6))
  if (magic !== MAGIC || prefix[6] !== 0) throw new Error(BAD_FILE)
  if (prefix[7] > VERSION) throw new Error('This library was exported by a newer version of Modexo.')
  const len = new DataView(prefix.buffer).getUint32(8, true)
  if (12 + len > file.size) throw new Error('This library file is incomplete.')
  let header: Header
  try {
    header = JSON.parse(await file.slice(12, 12 + len).text())
  } catch {
    throw new Error(BAD_FILE)
  }
  if (header.app !== 'modexo' || !Array.isArray(header.entries)) throw new Error(BAD_FILE)
  const base = 12 + len
  const blob = (r: BlobRef) => {
    if (base + r.offset + r.length > file.size) throw new Error('This library file is incomplete.')
    // Copy into a standalone Blob so the stored entry does not depend on the picked file.
    return new Blob([file.slice(base + r.offset, base + r.offset + r.length)], { type: r.type })
  }
  const entries: Entry[] = header.entries.map((m) => ({
    ...normalizeEntryMeta(m as unknown as Record<string, unknown>),
    image: blob(m.image),
    thumb: blob(m.thumb),
    clip: m.clip ? blob(m.clip) : null,
  }))
  const projects = Array.isArray(header.projects)
    ? header.projects.map((p) => normalizeProject(p as unknown as Record<string, unknown>)).filter((p) => p.id)
    : []
  return { entries: entries.filter((e) => e.id), projects }
}

export interface MergeResult<T> {
  toWrite: T[]
  added: number
  updated: number
  skipped: number
}

/** Newer edits win, matched by id. Nothing local is ever deleted by an import. */
export function merge<T extends { id: string; updatedAt: number }>(local: T[], incoming: T[]): MergeResult<T> {
  const byId = new Map(local.map((e) => [e.id, e]))
  const toWrite: T[] = []
  let added = 0
  let updated = 0
  let skipped = 0
  for (const e of incoming) {
    const cur = byId.get(e.id)
    if (!cur) {
      added++
      toWrite.push(e)
    } else if (e.updatedAt > cur.updatedAt) {
      updated++
      toWrite.push(e)
    } else skipped++
  }
  return { toWrite, added, updated, skipped }
}

export function downloadBlob(blob: Blob, filename: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
