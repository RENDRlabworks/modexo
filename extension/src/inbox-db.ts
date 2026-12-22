import type { CaptureSummary, StoredCapture } from './shared'

/** Saves waiting for the Modexo app, in the extension's own IndexedDB. */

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

/** A clip nobody named in this long lost its page along the way. It goes to the app as it is, so none is lost. */
const FORGOTTEN = 10 * 60_000

async function waiting() {
  const all = await tx<StoredCapture[]>('readonly', (s) => s.getAll())
  return all.filter((c) => !c.draft || Date.now() - c.createdAt > FORGOTTEN)
}

export const count = async () => (await waiting()).length

/** Oldest first, so the app adds them in the order they were saved. */
export async function list(): Promise<CaptureSummary[]> {
  return (await waiting())
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((c) => ({
      id: c.id,
      createdAt: c.createdAt,
      kind: c.kind,
      url: c.url,
      title: c.title,
      name: c.name,
      files: c.files.length,
      hasClip: !!c.clip,
      project: c.project ?? null,
    }))
}
