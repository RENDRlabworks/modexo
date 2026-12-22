import type { Entry, Project, Tombstone } from './types'
import { entryRecord, normalizeEntry, normalizeProject } from './model'

const DB_NAME = 'modexo'
const STORE = 'entries'
const TOMBS = 'tombstones'
const PROJECTS = 'projects'

let dbPromise: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      // Version 3 adds projects. Entries in the old shape are upgraded as they are read.
      const req = indexedDB.open(DB_NAME, 3)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(TOMBS)) db.createObjectStore(TOMBS, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' })
      }
      // Another tab still on an older version would block the upgrade forever; let it go.
      req.onblocked = () => console.warn('Modexo storage upgrade is waiting for other tabs to close.')
      req.onsuccess = () => {
        const db = req.result
        // Let a newer version in another tab upgrade; this tab reopens on its next call.
        db.onversionchange = () => {
          db.close()
          dbPromise = null
        }
        resolve(db)
      }
      req.onerror = () => reject(req.error)
    })
  }
  return dbPromise
}

function tx<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void,
  storeName = STORE,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(storeName, mode)
        const req = run(t.objectStore(storeName))
        t.oncomplete = () => resolve(req ? req.result : (undefined as T))
        t.onerror = () => reject(t.error)
        t.onabort = () => reject(t.error ?? new Error('Transaction aborted'))
      }),
  )
}

/** What is written for an entry: the stored form, its media and its sync bookkeeping. */
const toRow = (e: Entry) => ({
  ...entryRecord(e),
  image: e.image,
  thumb: e.thumb,
  clip: e.clip,
  imagePath: e.imagePath,
  thumbPath: e.thumbPath,
  clipPath: e.clipPath,
  syncedAt: e.syncedAt,
})

export async function getAll(): Promise<Entry[]> {
  const all = await tx<Record<string, unknown>[]>('readonly', (s) => s.getAll())
  return all.map(normalizeEntry).sort((a, b) => b.createdAt - a.createdAt)
}

export function putMany(entries: Entry[]): Promise<void> {
  return tx('readwrite', (s) => {
    for (const e of entries) s.put(toRow(e))
  })
}

export function removeMany(ids: string[]): Promise<void> {
  return tx('readwrite', (s) => {
    for (const id of ids) s.delete(id)
  })
}

export async function getProjects(): Promise<Project[]> {
  const all = await tx<Record<string, unknown>[]>('readonly', (s) => s.getAll(), PROJECTS)
  return all.map(normalizeProject)
}

export function putProjects(items: Project[]): Promise<void> {
  return tx(
    'readwrite',
    (s) => {
      for (const p of items) s.put(p)
    },
    PROJECTS,
  )
}

export function removeProjects(ids: string[]): Promise<void> {
  return tx(
    'readwrite',
    (s) => {
      for (const id of ids) s.delete(id)
    },
    PROJECTS,
  )
}

export function getTombstones(): Promise<Tombstone[]> {
  return tx<Tombstone[]>('readonly', (s) => s.getAll(), TOMBS)
}

export function putTombstones(items: Tombstone[]): Promise<void> {
  return tx(
    'readwrite',
    (s) => {
      for (const t of items) s.put(t)
    },
    TOMBS,
  )
}

export function removeTombstones(ids: string[]): Promise<void> {
  return tx(
    'readwrite',
    (s) => {
      for (const id of ids) s.delete(id)
    },
    TOMBS,
  )
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    try {
      return crypto.randomUUID()
    } catch {
      /* insecure context, fall through */
    }
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
