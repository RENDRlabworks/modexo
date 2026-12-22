import type { Entry, Project, Tombstone } from './types'
import * as db from './db'
import { entryRecord, normalizeEntryMeta, normalizeProject } from './model'

export type SyncState =
  | 'checking'
  | 'unavailable' // no sync server, e.g. a plain static host
  | 'unconfigured' // server has no passcode set
  | 'signed-out'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error'

export interface SyncStatus {
  state: SyncState
  lastSync: number
  message: string
  done: number
  total: number
}

interface IndexItem {
  id: string
  updatedAt: number
  deleted: boolean
}

/** Entry metadata as the server returns it. May be in the version 1 shape. */
type RemoteEntry = Record<string, unknown> & {
  id: string
  updatedAt: number
  imagePath: string
  thumbPath: string
  clipPath: string
  imageType: string
  thumbType: string
  clipType: string
  urls: Record<string, string>
}

interface Options {
  getEntries: () => Entry[]
  /** Writes to IndexedDB and app state. */
  apply: (upserts: Entry[], removedIds: string[]) => Promise<void>
  getProjects: () => Project[]
  /** Writes to IndexedDB and app state. */
  applyProjects: (upserts: Project[], removedIds: string[]) => Promise<void>
}

const isProjectTomb = (t: Tombstone) => t.kind === 'project'

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

const LAST_SYNC_KEY = 'modexo:lastSync'
/** Set once this device has asked the server for categories an older version of the app dropped. */
const CATEGORIES_KEY = 'modexo:categoriesRead'

async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  })
  const type = res.headers.get('content-type') ?? ''
  if (!type.includes('application/json')) throw new HttpError(res.status === 200 ? 404 : res.status, 'No sync server')
  const data = await res.json()
  if (!res.ok) throw new HttpError(res.status, data?.error ?? `Request failed (${res.status})`)
  return data as T
}

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
}

async function uploadMedia(blob: Blob, kind: string): Promise<string> {
  const ext = EXT[blob.type] ?? 'bin'
  const pathname = `media/${kind}.${ext}`
  if (import.meta.env.DEV) {
    const res = await fetch(`/api/dev-blob?path=${encodeURIComponent(pathname)}`, {
      method: 'PUT',
      body: blob,
      headers: { 'content-type': blob.type || 'application/octet-stream' },
    })
    if (!res.ok) throw new HttpError(res.status, 'Upload failed')
    return ((await res.json()) as { pathname: string }).pathname
  }
  const { upload } = await import('@vercel/blob/client')
  const result = await upload(pathname, blob, {
    access: 'private',
    handleUploadUrl: '/api/upload',
    contentType: blob.type || undefined,
    multipart: blob.size > 8 * 1024 * 1024,
  })
  return result.pathname
}

async function download(path: string, url: string | undefined, type: string): Promise<Blob> {
  const attempt = async (u: string) => {
    const res = await fetch(u, { cache: 'no-store', credentials: u.startsWith('/') ? 'same-origin' : 'omit' })
    if (!res.ok) throw new HttpError(res.status, 'Download failed')
    const b = await res.blob()
    return b.type || !type ? b : new Blob([b], { type })
  }
  if (url) {
    try {
      return await attempt(url)
    } catch {
      /* fall back to the proxy below */
    }
  }
  return attempt(`/api/media?path=${encodeURIComponent(path)}`)
}

const toRemote = (e: Entry) => ({
  ...entryRecord(e),
  imagePath: e.imagePath,
  thumbPath: e.thumbPath,
  clipPath: e.clip ? e.clipPath : '',
  imageType: e.image.type,
  thumbType: e.thumb.type,
  clipType: e.clip?.type ?? '',
})

function toRemoteProject(p: Project) {
  const { syncedAt: _s, ...rest } = p
  return rest
}

export function createSync({ getEntries, apply, getProjects, applyProjects }: Options) {
  let lastSync = 0
  let categoriesRead = false
  try {
    lastSync = Number(localStorage.getItem(LAST_SYNC_KEY)) || 0
    categoriesRead = !!localStorage.getItem(CATEGORIES_KEY)
  } catch {
    /* storage blocked */
  }
  let status: SyncStatus = { state: 'checking', lastSync, message: '', done: 0, total: 0 }
  const listeners = new Set<(s: SyncStatus) => void>()
  let running = false
  let again = false
  let timer = 0

  const set = (patch: Partial<SyncStatus>) => {
    status = { ...status, ...patch }
    listeners.forEach((l) => l(status))
  }

  const fail = (err: unknown) => {
    if (err instanceof HttpError) {
      if (err.status === 401) return set({ state: 'signed-out', message: '' })
      if (err.status === 503) return set({ state: 'unconfigured', message: err.message })
      if (err.status === 404) return set({ state: 'unavailable', message: '' })
      return set({ state: 'error', message: err.message })
    }
    if (!navigator.onLine || err instanceof TypeError) return set({ state: 'offline', message: '' })
    set({ state: 'error', message: (err as Error)?.message ?? 'Sync failed' })
  }

  /** Apply an update to an entry without clobbering an edit made while sync was busy. */
  const applySafely = async (snapshot: Entry, patch: Partial<Entry>, markSynced: boolean) => {
    const current = getEntries().find((e) => e.id === snapshot.id)
    if (!current) return
    if (current.updatedAt === snapshot.updatedAt) {
      await apply([{ ...current, ...patch, ...(markSynced ? { syncedAt: snapshot.updatedAt } : {}) }], [])
      return
    }
    // Edited meanwhile: keep upload paths only for media that did not change.
    const keep: Partial<Entry> = {}
    if (current.image === snapshot.image && patch.imagePath) keep.imagePath = patch.imagePath
    if (current.thumb === snapshot.thumb && patch.thumbPath) keep.thumbPath = patch.thumbPath
    if (current.clip && current.clip === snapshot.clip && patch.clipPath) keep.clipPath = patch.clipPath
    if (Object.keys(keep).length) await apply([{ ...current, ...keep }], [])
  }

  async function push(e: Entry): Promise<'ok' | 'conflict'> {
    const paths: Partial<Entry> = {}
    if (!e.imagePath) paths.imagePath = await uploadMedia(e.image, 'image')
    if (!e.thumbPath) paths.thumbPath = await uploadMedia(e.thumb, 'thumb')
    if (e.clip && !e.clipPath) paths.clipPath = await uploadMedia(e.clip, 'clip')
    const withPaths = { ...e, ...paths }
    if (Object.keys(paths).length) await applySafely(e, paths, false)
    try {
      await api('POST', '/api/library', { op: 'put', entry: toRemote(withPaths) })
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) return 'conflict'
      throw err
    }
    await applySafely(e, paths, true)
    return 'ok'
  }

  async function pull(ids: string[], tombIds: Set<string>) {
    for (let i = 0; i < ids.length; i += 20) {
      const batch = ids.slice(i, i + 20)
      const { entries } = await api<{ entries: RemoteEntry[] }>('POST', '/api/library', { op: 'read', ids: batch })
      for (const r of entries) {
        const [thumb, image, clip] = await Promise.all([
          download(r.thumbPath, r.urls[r.thumbPath], r.thumbType),
          download(r.imagePath, r.urls[r.imagePath], r.imageType),
          r.clipPath ? download(r.clipPath, r.urls[r.clipPath], r.clipType) : Promise.resolve(null),
        ])
        const entry: Entry = {
          ...normalizeEntryMeta(r),
          image,
          thumb,
          clip,
          imagePath: r.imagePath,
          thumbPath: r.thumbPath,
          clipPath: r.clipPath,
          syncedAt: r.updatedAt,
        }
        if (tombIds.has(r.id)) await db.removeTombstones([r.id])
        await apply([entry], [])
        set({ done: status.done + 1 })
      }
    }
  }

  /**
   * Versions before 2026-12-22 knew a fixed list of types and dropped any other from what they pulled, without
   * changing when the entry was last edited, so no later sync would notice. Asks the server once per device.
   */
  async function restoreCategories(remote: Map<string, IndexItem>) {
    if (categoriesRead) return
    const bare = (e: Entry) => !e.category && remote.get(e.id)?.updatedAt === e.updatedAt
    const ids = getEntries().filter(bare).map((e) => e.id)
    for (let i = 0; i < ids.length; i += 20) {
      const { entries } = await api<{ entries: RemoteEntry[] }>('POST', '/api/library', { op: 'read', ids: ids.slice(i, i + 20) })
      const found = new Map(entries.map((r) => [r.id, normalizeEntryMeta(r).category]))
      const fixed = getEntries().filter((e) => bare(e) && found.get(e.id))
      if (fixed.length) await apply(fixed.map((e) => ({ ...e, category: found.get(e.id)! })), [])
    }
    categoriesRead = true
  }

  /** Projects carry no media, so they sync in one small pass after entries. */
  async function runProjects(index: IndexItem[], tombs: Tombstone[]) {
    const remote = new Map(index.map((r) => [r.id, r]))
    const local = getProjects()
    const localIds = new Set(local.map((p) => p.id))
    const tombIds = new Set(tombs.map((t) => t.id))
    const pulls: string[] = []
    const pushes: Project[] = []
    const removeLocal: string[] = []
    const markSynced: Project[] = []
    for (const p of local) {
      const r = remote.get(p.id)
      if (!r) pushes.push(p)
      else if (r.deleted && r.updatedAt >= p.updatedAt) removeLocal.push(p.id)
      else if (r.deleted || r.updatedAt < p.updatedAt) pushes.push(p)
      else if (r.updatedAt > p.updatedAt) pulls.push(p.id)
      else if (p.syncedAt !== p.updatedAt) markSynced.push({ ...p, syncedAt: p.updatedAt })
    }
    for (const t of tombs) {
      const r = remote.get(t.id)
      if (r && !r.deleted && r.updatedAt > t.updatedAt) pulls.push(t.id)
      else if (t.synced) continue
      else if (r && r.deleted) await db.putTombstones([{ ...t, synced: true }])
      else {
        try {
          await api('POST', '/api/library', { op: 'delete-project', id: t.id, updatedAt: t.updatedAt })
          await db.putTombstones([{ ...t, synced: true }])
        } catch (err) {
          if (!(err instanceof HttpError && err.status === 409)) throw err
          pulls.push(t.id)
        }
      }
    }
    for (const r of index) if (!r.deleted && !localIds.has(r.id) && !tombIds.has(r.id)) pulls.push(r.id)

    if (removeLocal.length) {
      await applyProjects([], removeLocal)
      await db.putTombstones(
        removeLocal.map((id) => ({ id, updatedAt: remote.get(id)!.updatedAt, synced: true, kind: 'project' as const })),
      )
    }
    if (markSynced.length) await applyProjects(markSynced, [])

    for (const p of pushes) {
      try {
        await api('POST', '/api/library', { op: 'put-project', project: toRemoteProject(p) })
        const cur = getProjects().find((x) => x.id === p.id)
        if (cur && cur.updatedAt === p.updatedAt) await applyProjects([{ ...cur, syncedAt: p.updatedAt }], [])
      } catch (err) {
        if (!(err instanceof HttpError && err.status === 409)) throw err
        pulls.push(p.id)
      }
    }
    const toPull = Array.from(new Set(pulls))
    for (let i = 0; i < toPull.length; i += 100) {
      const { projects } = await api<{ projects: Record<string, unknown>[] }>('POST', '/api/library', {
        op: 'read-projects',
        ids: toPull.slice(i, i + 100),
      })
      const got = projects.map((raw) => ({ ...normalizeProject(raw), syncedAt: Number(raw.updatedAt) }))
      const settled = got.filter((p) => tombIds.has(p.id)).map((p) => p.id)
      if (settled.length) await db.removeTombstones(settled)
      if (got.length) await applyProjects(got, [])
    }
  }

  async function run() {
    set({ state: 'syncing', message: '', done: 0, total: 0 })
    const { entries: index, projects: projectIndex = [] } = await api<{
      entries: IndexItem[]
      projects?: IndexItem[]
    }>('GET', '/api/library')
    const remote = new Map(index.map((r) => [r.id, r]))
    const local = getEntries()
    const localIds = new Set(local.map((e) => e.id))
    const allTombs = await db.getTombstones()
    const tombs = allTombs.filter((t) => !isProjectTomb(t))
    const tombIds = new Set(tombs.map((t) => t.id))

    const pulls: string[] = []
    const pushes: Entry[] = []
    const removeLocal: string[] = []
    const markSynced: Entry[] = []
    const pushTombs: Tombstone[] = []
    const settledTombs: Tombstone[] = []

    for (const e of local) {
      const r = remote.get(e.id)
      if (!r) pushes.push(e)
      else if (r.deleted && r.updatedAt >= e.updatedAt) removeLocal.push(e.id)
      else if (r.deleted) pushes.push(e)
      else if (r.updatedAt > e.updatedAt) pulls.push(e.id)
      else if (r.updatedAt < e.updatedAt) pushes.push(e)
      else if (e.syncedAt !== e.updatedAt) markSynced.push({ ...e, syncedAt: e.updatedAt })
    }
    for (const t of tombs) {
      const r = remote.get(t.id)
      if (r && !r.deleted && r.updatedAt > t.updatedAt) pulls.push(t.id)
      else if (!t.synced) (r && r.deleted ? settledTombs : pushTombs).push(t)
    }
    for (const r of index) {
      if (!r.deleted && !localIds.has(r.id) && !tombIds.has(r.id)) pulls.push(r.id)
    }

    set({ total: pulls.length + pushes.length + pushTombs.length })

    if (removeLocal.length) {
      await apply([], removeLocal)
      await db.putTombstones(removeLocal.map((id) => ({ id, updatedAt: remote.get(id)!.updatedAt, synced: true })))
    }
    if (markSynced.length) await apply(markSynced, [])
    if (settledTombs.length) await db.putTombstones(settledTombs.map((t) => ({ ...t, synced: true })))

    for (const t of pushTombs) {
      try {
        await api('POST', '/api/library', { op: 'delete', id: t.id, updatedAt: t.updatedAt })
        await db.putTombstones([{ ...t, synced: true }])
      } catch (err) {
        if (!(err instanceof HttpError && err.status === 409)) throw err
        pulls.push(t.id)
      }
      set({ done: status.done + 1 })
    }
    for (const e of pushes) {
      if ((await push(e)) === 'conflict') pulls.push(e.id)
      set({ done: status.done + 1 })
    }
    const toPull = Array.from(new Set(pulls))
    if (toPull.length) {
      set({ total: Math.max(status.total, status.done + toPull.length) })
      await pull(toPull, tombIds)
    }

    await restoreCategories(remote)
    await runProjects(projectIndex, allTombs.filter(isProjectTomb))

    lastSync = Date.now()
    try {
      localStorage.setItem(LAST_SYNC_KEY, String(lastSync))
      localStorage.setItem(CATEGORIES_KEY, '1')
    } catch {
      /* storage blocked */
    }
    set({ state: 'synced', lastSync, message: '', done: 0, total: 0 })
  }

  const canRun = () => ['synced', 'error', 'offline', 'syncing'].includes(status.state)

  async function syncNow() {
    if (!canRun()) return
    if (running) {
      again = true
      return
    }
    running = true
    try {
      do {
        again = false
        await run()
      } while (again)
    } catch (err) {
      fail(err)
    } finally {
      running = false
    }
  }

  return {
    get status() {
      return status
    },
    subscribe(fn: (s: SyncStatus) => void) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    async init() {
      try {
        const s = await api<{ configured: boolean; authed: boolean }>('GET', '/api/session')
        if (!s.configured) return set({ state: 'unconfigured', message: '' })
        if (!s.authed) return set({ state: 'signed-out' })
        set({ state: 'synced' })
        await syncNow()
      } catch (err) {
        fail(err)
      }
    },
    /** Debounced sync after local changes. */
    request() {
      clearTimeout(timer)
      timer = window.setTimeout(syncNow, 600)
    },
    syncNow,
    async signIn(passcode: string) {
      await api('POST', '/api/session', { passcode })
      set({ state: 'synced', message: '' })
      void syncNow()
    },
    async signOut() {
      await api('DELETE', '/api/session').catch(() => {})
      set({ state: 'signed-out', message: '' })
    },
  }
}

export type Sync = ReturnType<typeof createSync>
