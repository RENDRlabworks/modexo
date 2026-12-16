import type { CaptureSummary, StoredCapture } from './shared'

/** The inbox: captures waiting for the Modexo app, in the extension's own IndexedDB. */

const DB = 'modexo-inbox'
const STORE = 'captures'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const q = indexedDB.open(DB, 1)
    q.onupgradeneeded = () => q.result.createObjectStore(STORE, { keyPath: 'id' })
    q.onsuccess = () => resolve(q.result)
    q.onerror = () => reject(q.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode)
    const r = fn(t.objectStore(STORE))
    t.oncomplete = () => {
      db.close()
      resolve(r ? r.result : (undefined as T))
    }
    t.onerror = () => {
      db.close()
      reject(t.error)
    }
  })
}

// Writers tell the background worker after a change, which bumps a counter in storage so open
// Modexo tabs and the toolbar badge hear about it. The offscreen recorder can't reach storage itself.

export async function put(c: StoredCapture) {
  await tx('readwrite', (s) => s.put(c))
}

export const get = (id: string) => tx<StoredCapture | undefined>('readonly', (s) => s.get(id))

export async function remove(id: string) {
  await tx('readwrite', (s) => s.delete(id))
}

export const count = () => tx<number>('readonly', (s) => s.count())

export async function list(): Promise<CaptureSummary[]> {
  const all = await tx<StoredCapture[]>('readonly', (s) => s.getAll())
  return all
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((c) => ({
      id: c.id,
      createdAt: c.createdAt,
      kind: c.kind,
      url: c.url,
      title: c.title,
      name: c.name,
      thumb: c.thumb,
      files: c.files.length,
      hasClip: !!c.clip,
      project: c.project ?? null,
      auto: !!c.auto,
      retakeOf: c.retakeOf ?? '',
    }))
}
