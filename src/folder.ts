import type { Entry, Project } from './types'
import * as db from './db'
import { categoryFromStored } from './categories'
import { entryRecord, normalizeEntryMeta, normalizeProject } from './model'
import { entryFiles, extOf, slugify } from './bundle'

/**
 * Library folder. Keeps the library in a folder the person picks, usually inside Dropbox, iCloud Drive or Google
 * Drive so their apps carry it to other computers. IndexedDB stays the working copy and this mirrors it both ways
 * by updatedAt, like server sync. The two can run side by side: neither touches the other's bookkeeping.
 *
 *   modexo.json                          marks the folder as a Modexo library
 *   README.md
 *   components/<name>-<id8>/             one per component, the same folder Download for AI makes,
 *     entry.json                         plus entry.json (what Modexo reads back) and the grid thumbnail
 *     README.md, screenshot.png, thumb.webp, clip.webm, files/...
 *   projects/<name>-<id8>.json
 *   deleted/<id>.json                    deletes, so other computers remove them too
 *
 * One file per item, never a shared index, so two computers saving at once never write the same file.
 */

type Dir = FileSystemDirectoryHandle
type Handle = FileSystemDirectoryHandle | FileSystemFileHandle
type Raw = Record<string, unknown>

export type FolderState = 'unsupported' | 'checking' | 'off' | 'needs-permission' | 'syncing' | 'synced' | 'error'

export interface FolderStatus {
  state: FolderState
  /** The folder's own name, as Finder or Explorer shows it. */
  name: string
  lastSync: number
  message: string
  done: number
  total: number
}

interface Options {
  getEntries: () => Entry[]
  /** Writes to IndexedDB and app state. */
  apply: (upserts: Entry[], removedIds: string[]) => Promise<void>
  getProjects: () => Project[]
  /** Writes to IndexedDB and app state. */
  applyProjects: (upserts: Project[], removedIds: string[]) => Promise<void>
  /** Called after changes from the folder land, so server sync can pass them on. */
  onPulled?: () => void
}

const MARKER = 'modexo.json'
const FORMAT = 'modexo-library'
const LAST_KEY = 'modexo:folderLastSync'
const ROOT_README = `# Modexo library

This folder holds a Modexo library. Each component has its own folder in \`components/\` with a README, its
picture and its code, so AI coding tools can read it. Projects are in \`projects/\`.

Make changes in Modexo rather than here. Modexo reads \`entry.json\` in each component folder and rewrites the
other files from it.
`

export const folderSupported = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window

// ---------------------------------------------------------------- file system helpers

function children(dir: Dir): AsyncIterable<Handle> {
  return (dir as unknown as { values(): AsyncIterable<Handle> }).values()
}

type Permission = 'granted' | 'denied' | 'prompt'
interface PermissionDir {
  queryPermission(o: { mode: 'readwrite' }): Promise<Permission>
  requestPermission(o: { mode: 'readwrite' }): Promise<Permission>
}
const permOf = (d: Dir) => d as unknown as PermissionDir

const isNotFound = (err: unknown) => (err as DOMException)?.name === 'NotFoundError'

async function readJson(dir: Dir, name: string): Promise<Raw | null> {
  try {
    const f = await (await dir.getFileHandle(name)).getFile()
    const raw = JSON.parse(await f.text())
    return raw && typeof raw === 'object' ? (raw as Raw) : null
  } catch {
    return null
  }
}

type Data = Blob | string | Uint8Array

async function writeAt(dir: Dir, path: string, data: Data) {
  const parts = path.split('/')
  const name = parts.pop()!
  let d = dir
  for (const p of parts) d = await d.getDirectoryHandle(p, { create: true })
  const w = await (await d.getFileHandle(name, { create: true })).createWritable()
  await w.write(data as FileSystemWriteChunkType)
  await w.close()
}

async function remove(dir: Dir, name: string) {
  try {
    await dir.removeEntry(name, { recursive: true })
  } catch (err) {
    if (!isNotFound(err)) throw err
  }
}

/** Every file under a folder, by path relative to it. */
async function listFiles(dir: Dir, prefix = '', out = new Map<string, FileSystemFileHandle>()) {
  for await (const h of children(dir)) {
    if (h.kind === 'file') out.set(prefix + h.name, h)
    else await listFiles(h, `${prefix}${h.name}/`, out)
  }
  return out
}

async function sameContent(h: FileSystemFileHandle, data: Data) {
  const f = await h.getFile()
  const size = typeof data === 'string' ? new TextEncoder().encode(data).length : data instanceof Blob ? data.size : data.length
  if (f.size !== size) return false
  // Media of the same size is taken as unchanged; text is small enough to compare.
  return typeof data === 'string' ? (await f.text()) === data : true
}

// ---------------------------------------------------------------- the saved folder

const KV_DB = 'modexo-folder'
const KV_STORE = 'kv'
const HANDLE_KEY = 'root'

function kv<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(KV_DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(KV_STORE)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const t = req.result.transaction(KV_STORE, mode)
      const r = run(t.objectStore(KV_STORE))
      t.oncomplete = () => {
        req.result.close()
        resolve(r ? r.result : (undefined as T))
      }
      t.onerror = () => reject(t.error)
    }
  })
}

const loadHandle = () => kv<Dir | undefined>('readonly', (s) => s.get(HANDLE_KEY)).catch(() => undefined)
const saveHandle = (h: Dir | null) => kv('readwrite', (s) => void (h ? s.put(h, HANDLE_KEY) : s.delete(HANDLE_KEY)))

/**
 * The folder to use inside what the person picked: the pick itself when it is a Modexo library or empty, an
 * existing Modexo library inside it, or else a new Modexo folder inside it, so a library never spills into
 * someone's Dropbox root.
 */
async function resolveRoot(pick: Dir): Promise<Dir> {
  if ((await readJson(pick, MARKER))?.format === FORMAT) return pick
  try {
    const sub = await pick.getDirectoryHandle('Modexo')
    if ((await readJson(sub, MARKER))?.format === FORMAT) return sub
  } catch {
    /* none */
  }
  for await (const h of children(pick)) {
    if (!h.name.startsWith('.') && h.name !== 'desktop.ini') return pick.getDirectoryHandle('Modexo', { create: true })
  }
  return pick
}

// ---------------------------------------------------------------- what goes in the files

const shortId = (id: string) => id.replace(/[^a-z0-9]/gi, '').slice(0, 8).toLowerCase() || 'item'
const itemName = (name: string, id: string, fallback: string) => `${slugify(name, fallback)}-${shortId(id)}`
const safeId = (id: string) => id.replace(/[^\w-]/g, '')

const mediaInfo = (file: string, b: Blob) => ({ file, type: b.type, size: b.size })

function entryJson(e: Entry, files: { image: string; thumb: string; clip?: string }) {
  return {
    format: 'modexo-entry',
    version: 1,
    ...entryRecord(e),
    media: {
      image: mediaInfo(files.image, e.image),
      thumb: mediaInfo(files.thumb, e.thumb),
      clip: e.clip && files.clip ? mediaInfo(files.clip, e.clip) : null,
    },
  }
}

function projectJson(p: Project) {
  const { syncedAt: _s, ...rest } = p
  return { format: 'modexo-project', version: 1, ...rest }
}

// ---------------------------------------------------------------- the engine

interface Indexed {
  id: string
  updatedAt: number
  /** Folder or file name. */
  name: string
  kind: string
  category: string
  lm: number
  size: number
}

interface Group {
  best: Indexed
  all: Indexed[]
}

function group(items: Indexed[]) {
  const out = new Map<string, Group>()
  for (const it of items) {
    const g = out.get(it.id)
    if (!g) out.set(it.id, { best: it, all: [it] })
    else {
      g.all.push(it)
      if (it.updatedAt > g.best.updatedAt) g.best = it
    }
  }
  return out
}

export function createFolderSync({ getEntries, apply, getProjects, applyProjects, onPulled }: Options) {
  let lastSync = 0
  try {
    lastSync = Number(localStorage.getItem(LAST_KEY)) || 0
  } catch {
    /* storage blocked */
  }
  let root: Dir | null = null
  let status: FolderStatus = {
    state: folderSupported() ? 'checking' : 'unsupported',
    name: '',
    lastSync,
    message: '',
    done: 0,
    total: 0,
  }
  const listeners = new Set<(s: FolderStatus) => void>()
  let running = false
  let again = false
  let timer = 0
  /** Parsed ids and dates, keyed by folder and file, reused while a file's size and date stay the same. */
  const cache = new Map<string, Indexed>()

  const set = (patch: Partial<FolderStatus>) => {
    status = { ...status, ...patch }
    listeners.forEach((l) => l(status))
  }

  async function index(dir: Dir, kind: 'c' | 'p' | 'd'): Promise<Indexed[]> {
    const out: Indexed[] = []
    for await (const h of children(dir)) {
      try {
        let file: File
        if (kind === 'c') {
          if (h.kind !== 'directory') continue
          file = await (await h.getFileHandle('entry.json')).getFile()
        } else {
          if (h.kind !== 'file' || !h.name.endsWith('.json')) continue
          file = await h.getFile()
        }
        const key = `${kind}/${h.name}`
        const hit = cache.get(key)
        if (hit && hit.lm === file.lastModified && hit.size === file.size) {
          out.push(hit)
          continue
        }
        const raw = JSON.parse(await file.text()) as Raw
        const id = typeof raw.id === 'string' ? raw.id : ''
        if (!id) continue
        const item = {
          id,
          updatedAt: Number(raw.updatedAt) || 0,
          name: h.name,
          kind: typeof raw.kind === 'string' ? raw.kind : 'entry',
          category: typeof raw.type === 'string' ? categoryFromStored(raw.type) : '',
          lm: file.lastModified,
          size: file.size,
        }
        cache.set(key, item)
        out.push(item)
      } catch {
        /* still syncing in from another computer, or not ours: try again next time */
      }
    }
    return out
  }

  async function writeEntry(comps: Dir, e: Entry, others: Indexed[]) {
    const name = itemName(e.name, e.id, 'component')
    const dir = await comps.getDirectoryHandle(name, { create: true })
    const files: { path: string; data: Data }[] = await entryFiles(e)
    const image = files[1].path // README.md is first, the screenshot second
    const thumb = `thumb.${extOf(e.thumb, 'webp')}`
    files.push({ path: thumb, data: e.thumb })
    const clip = e.clip ? files.find((f) => f.path.startsWith('clip.'))?.path : undefined
    const have = await listFiles(dir)
    const wanted = new Set(files.map((f) => f.path))
    for (const f of files) {
      const old = have.get(f.path)
      if (old && (await sameContent(old, f.data))) continue
      await writeAt(dir, f.path, f.data)
    }
    for (const p of have.keys()) {
      if (wanted.has(p) || p === 'entry.json') continue
      const parts = p.split('/')
      // A whole subfolder nothing is written to goes at once, otherwise just the file.
      if (parts.length > 1 && ![...wanted].some((w) => w.startsWith(`${parts[0]}/`))) await remove(dir, parts[0])
      else if (parts.length === 1) await remove(dir, p)
      else {
        let d = dir
        for (const seg of parts.slice(0, -1)) d = await d.getDirectoryHandle(seg)
        await remove(d, parts[parts.length - 1])
      }
    }
    // Written last: a folder without it is skipped, so a half-written copy is never read.
    await writeAt(dir, 'entry.json', JSON.stringify(entryJson(e, { image, thumb, clip }), null, 2) + '\n')
    cache.delete(`c/${name}`)
    for (const o of others) {
      if (o.name === name) continue
      await remove(comps, o.name)
      cache.delete(`c/${o.name}`)
    }
  }

  async function readEntry(comps: Dir, item: Indexed, local: Entry | undefined): Promise<Entry> {
    const dir = await comps.getDirectoryHandle(item.name)
    const raw = JSON.parse(await (await (await dir.getFileHandle('entry.json')).getFile()).text()) as Raw
    const media = (raw.media ?? {}) as Record<string, { file?: string; type?: string; size?: number } | null>
    const blob = async (key: string, mine: Blob | null | undefined): Promise<Blob | null> => {
      const m = media[key]
      if (!m?.file) return null
      // Same type and size as this device's copy: keep it, and with it any upload sync already did.
      if (mine && mine.size === m.size && mine.type === (m.type ?? '')) return mine
      const f = await (await dir.getFileHandle(m.file)).getFile()
      return new Blob([await f.arrayBuffer()], { type: m.type || f.type })
    }
    const image = await blob('image', local?.image)
    if (!image) throw new Error('No screenshot')
    const thumb = (await blob('thumb', local?.thumb)) ?? image
    const clip = await blob('clip', local?.clip)
    return {
      ...normalizeEntryMeta(raw),
      image,
      thumb,
      clip,
      imagePath: local && image === local.image ? local.imagePath : '',
      thumbPath: local && thumb === local.thumb ? local.thumbPath : '',
      clipPath: local && clip && clip === local.clip ? local.clipPath : '',
      syncedAt: local?.syncedAt,
    }
  }

  async function markDeleted(dels: Dir, id: string, kind: 'entry' | 'project', updatedAt: number) {
    await writeAt(dels, `${safeId(id)}.json`, JSON.stringify({ id, kind, updatedAt }) + '\n')
  }

  async function run() {
    const dir = root
    if (!dir) return
    if ((await permOf(dir).queryPermission({ mode: 'readwrite' })) !== 'granted') return set({ state: 'needs-permission' })
    set({ state: 'syncing', message: '', done: 0, total: 0 })
    // Throws NotFoundError when the folder was moved or deleted.
    const comps = await dir.getDirectoryHandle('components', { create: true })
    if ((await readJson(dir, MARKER))?.format !== FORMAT) {
      await writeAt(dir, MARKER, JSON.stringify({ format: FORMAT, version: 1, createdAt: Date.now() }, null, 2) + '\n')
      await writeAt(dir, 'README.md', ROOT_README)
    }
    const projs = await dir.getDirectoryHandle('projects', { create: true })
    const dels = await dir.getDirectoryHandle('deleted', { create: true })
    const [cItems, pItems, dItems] = await Promise.all([index(comps, 'c'), index(projs, 'p'), index(dels, 'd')])
    const deleted = new Map(dItems.map((d) => [d.id, d]))
    const tombs = await db.getTombstones()
    let pulled = false

    // Entries
    {
      const remote = group(cItems)
      const local = getEntries()
      const localIds = new Set(local.map((e) => e.id))
      const tombList = tombs.filter((t) => t.kind !== 'project')
      const tombIds = new Set(tombList.map((t) => t.id))
      const pulls: Group[] = []
      const pushes: Entry[] = []
      const removeLocal: { id: string; updatedAt: number }[] = []
      const removeRemote: { id: string; all: Indexed[]; updatedAt: number; mark: boolean }[] = []
      const dropped: Entry[] = []

      for (const e of local) {
        const r = remote.get(e.id)
        const d = deleted.get(e.id)
        const at = r?.best.updatedAt ?? 0
        if (d && d.updatedAt >= e.updatedAt && d.updatedAt >= at) {
          removeLocal.push({ id: e.id, updatedAt: d.updatedAt })
          if (r) removeRemote.push({ id: e.id, all: r.all, updatedAt: d.updatedAt, mark: false })
        } else if (!r || at < e.updatedAt) pushes.push(e)
        else if (at > e.updatedAt) pulls.push(r)
        // Versions before 2026-12-22 dropped a category they didn't know without changing the date.
        else if (!e.category && r.best.category) dropped.push({ ...e, category: r.best.category })
      }
      for (const t of tombList) {
        const r = remote.get(t.id)
        if (!r || localIds.has(t.id)) continue
        if (r.best.updatedAt > t.updatedAt) pulls.push(r)
        else removeRemote.push({ id: t.id, all: r.all, updatedAt: t.updatedAt, mark: true })
      }
      for (const [id, r] of remote) {
        if (localIds.has(id) || tombIds.has(id)) continue
        const d = deleted.get(id)
        if (d && d.updatedAt >= r.best.updatedAt) removeRemote.push({ id, all: r.all, updatedAt: d.updatedAt, mark: false })
        else pulls.push(r)
      }

      set({ total: pulls.length + pushes.length + removeRemote.length })
      if (dropped.length) await apply(dropped, [])
      if (removeLocal.length) {
        await apply(
          [],
          removeLocal.map((x) => x.id),
        )
        // Unsynced, so server sync passes the delete on too.
        await db.putTombstones(removeLocal.map((x) => ({ id: x.id, updatedAt: x.updatedAt, synced: false })))
        pulled = true
      }
      for (const x of removeRemote) {
        for (const it of x.all) {
          await remove(comps, it.name)
          cache.delete(`c/${it.name}`)
        }
        if (x.mark) await markDeleted(dels, x.id, 'entry', x.updatedAt)
        set({ done: status.done + 1 })
      }
      for (const e of pushes) {
        await writeEntry(comps, e, remote.get(e.id)?.all ?? [])
        set({ done: status.done + 1 })
      }
      for (const r of pulls) {
        try {
          const before = getEntries().find((e) => e.id === r.best.id)
          const entry = await readEntry(comps, r.best, before)
          // Edited here while it was being read: this device's copy is newer and goes out next round.
          const now = getEntries().find((e) => e.id === entry.id)
          if (now && now.updatedAt >= entry.updatedAt) continue
          if (tombIds.has(entry.id)) await db.removeTombstones([entry.id])
          await apply([entry], [])
          pulled = true
        } catch {
          /* a file is still arriving from another computer: next round */
        }
        set({ done: status.done + 1 })
      }
    }

    // Projects carry no media: one small pass after entries.
    {
      const remote = group(pItems)
      const local = getProjects()
      const localIds = new Set(local.map((p) => p.id))
      const tombList = tombs.filter((t) => t.kind === 'project')
      const tombIds = new Set(tombList.map((t) => t.id))
      const removeLocal: { id: string; updatedAt: number }[] = []
      const pulls: Group[] = []

      const write = async (p: Project, others: Indexed[]) => {
        const name = `${itemName(p.name, p.id, 'project')}.json`
        await writeAt(projs, name, JSON.stringify(projectJson(p), null, 2) + '\n')
        cache.delete(`p/${name}`)
        for (const o of others) {
          if (o.name === name) continue
          await remove(projs, o.name)
          cache.delete(`p/${o.name}`)
        }
      }
      const drop = async (r: Group) => {
        for (const o of r.all) {
          await remove(projs, o.name)
          cache.delete(`p/${o.name}`)
        }
      }

      for (const p of local) {
        const r = remote.get(p.id)
        const d = deleted.get(p.id)
        const at = r?.best.updatedAt ?? 0
        if (d && d.updatedAt >= p.updatedAt && d.updatedAt >= at) {
          removeLocal.push({ id: p.id, updatedAt: d.updatedAt })
          if (r) await drop(r)
        } else if (!r || at < p.updatedAt) await write(p, r?.all ?? [])
        else if (at > p.updatedAt) pulls.push(r)
      }
      for (const t of tombList) {
        const r = remote.get(t.id)
        if (!r || localIds.has(t.id)) continue
        if (r.best.updatedAt > t.updatedAt) pulls.push(r)
        else {
          await drop(r)
          await markDeleted(dels, t.id, 'project', t.updatedAt)
        }
      }
      for (const [id, r] of remote) {
        if (localIds.has(id) || tombIds.has(id)) continue
        const d = deleted.get(id)
        if (d && d.updatedAt >= r.best.updatedAt) await drop(r)
        else pulls.push(r)
      }
      if (removeLocal.length) {
        await applyProjects(
          [],
          removeLocal.map((x) => x.id),
        )
        await db.putTombstones(
          removeLocal.map((x) => ({ id: x.id, updatedAt: x.updatedAt, synced: false, kind: 'project' as const })),
        )
        pulled = true
      }
      const got: Project[] = []
      for (const r of pulls) {
        const raw = await readJson(projs, r.best.name)
        if (!raw) continue
        const p = normalizeProject(raw)
        const now = getProjects().find((x) => x.id === p.id)
        if (now && now.updatedAt >= p.updatedAt) continue
        got.push({ ...p, syncedAt: now?.syncedAt })
      }
      if (got.length) {
        const settled = got.filter((p) => tombIds.has(p.id)).map((p) => p.id)
        if (settled.length) await db.removeTombstones(settled)
        await applyProjects(got, [])
        pulled = true
      }
    }

    lastSync = Date.now()
    try {
      localStorage.setItem(LAST_KEY, String(lastSync))
    } catch {
      /* storage blocked */
    }
    set({ state: 'synced', lastSync, message: '', done: 0, total: 0 })
    if (pulled) onPulled?.()
  }

  function fail(err: unknown) {
    const name = (err as DOMException)?.name
    if (name === 'NotAllowedError' || name === 'SecurityError') return set({ state: 'needs-permission', message: '' })
    if (name === 'NotFoundError') {
      return set({ state: 'error', message: 'The folder was moved, renamed or deleted. Choose it again.' })
    }
    if (name === 'QuotaExceededError') return set({ state: 'error', message: 'The disk is full.' })
    set({ state: 'error', message: (err as Error)?.message || 'Could not save to the folder.' })
  }

  async function syncNow() {
    if (!root || status.state === 'needs-permission') return
    if (running) {
      again = true
      return
    }
    running = true
    try {
      do {
        again = false
        // One tab at a time, so two tabs never write the same files.
        if (navigator.locks) await navigator.locks.request('modexo-folder', run)
        else await run()
      } while (again)
    } catch (err) {
      fail(err)
    } finally {
      running = false
    }
  }

  async function use(dir: Dir) {
    root = dir
    cache.clear()
    await saveHandle(dir)
    set({ state: 'syncing', name: dir.name, message: '', done: 0, total: 0 })
    void syncNow()
  }

  return {
    get status() {
      return status
    },
    subscribe(fn: (s: FolderStatus) => void) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    async init() {
      if (status.state === 'unsupported') return
      const h = await loadHandle()
      if (!h || h.kind !== 'directory') return set({ state: 'off' })
      root = h
      const p = await permOf(h)
        .queryPermission({ mode: 'readwrite' })
        .catch(() => 'prompt' as const)
      set({ name: h.name, state: p === 'granted' ? 'synced' : 'needs-permission' })
      if (p === 'granted') await syncNow()
    },
    /** Debounced sync after local changes. */
    request() {
      if (!root) return
      clearTimeout(timer)
      timer = window.setTimeout(syncNow, 600)
    },
    syncNow,
    /** Asks again for access to the saved folder. Must run from a click. */
    async allow() {
      if (!root) return false
      const p = await permOf(root).requestPermission({ mode: 'readwrite' })
      if (p !== 'granted') return false
      set({ state: 'syncing', message: '', done: 0, total: 0 })
      void syncNow()
      return true
    },
    /** Lets the person pick a folder and starts using it. Must run from a click. Null when they cancel. */
    async choose(): Promise<string | null> {
      const w = window as unknown as { showDirectoryPicker(o: object): Promise<Dir> }
      let pick: Dir
      try {
        pick = await w.showDirectoryPicker({ id: 'modexo-library', mode: 'readwrite', startIn: 'documents' })
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return null
        throw err
      }
      const dir = await resolveRoot(pick)
      await use(dir)
      return dir.name
    },
    /** Stops using the folder. The folder and this browser's library both stay as they are. */
    async stop() {
      root = null
      cache.clear()
      clearTimeout(timer)
      await saveHandle(null)
      set({ state: 'off', name: '', message: '', done: 0, total: 0 })
    },
  }
}

export type FolderSync = ReturnType<typeof createFolderSync>

export const folderOn = (s: FolderStatus) => !['unsupported', 'checking', 'off'].includes(s.state)
