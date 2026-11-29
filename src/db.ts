import type { Entry } from './types'

const DB_NAME = 'modexo'
const STORE = 'entries'

let dbPromise: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return dbPromise
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode)
        const req = run(t.objectStore(STORE))
        t.oncomplete = () => resolve(req ? req.result : (undefined as T))
        t.onerror = () => reject(t.error)
        t.onabort = () => reject(t.error ?? new Error('Transaction aborted'))
      }),
  )
}

export async function getAll(): Promise<Entry[]> {
  const all = await tx<Entry[]>('readonly', (s) => s.getAll())
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

export function put(entry: Entry): Promise<void> {
  return tx('readwrite', (s) => {
    s.put(entry)
  })
}

export function putMany(entries: Entry[]): Promise<void> {
  return tx('readwrite', (s) => {
    for (const e of entries) s.put(e)
  })
}

export function remove(id: string): Promise<void> {
  return tx('readwrite', (s) => {
    s.delete(id)
  })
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

/** Ask the browser to keep our data even under storage pressure. */
export function requestPersistence() {
  navigator.storage?.persist?.().catch(() => {})
}
