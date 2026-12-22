import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Category, Entry, Project } from './types'
import * as db from './db'
import { merge, readLibrary } from './archive'
import { byLabel, cleanCategory } from './categories'
import { createFolderSync, type FolderSync } from './folder'
import { requestPersistence } from './protection'
import { createSync } from './sync'

/**
 * The library: components, categories and projects, kept in this browser and passed on to the library folder and the
 * sync server when they are on. Everything that changes it goes through here. Changes that can be taken back return
 * a function that does.
 */

const byNewest = (a: Entry, b: Entry) => b.createdAt - a.createdAt
const byName = (a: Project, b: Project) => byLabel(a.name, b.name)
/** Alphabetical, with Other at the end where people look for it. */
const byCategory = (a: Category, b: Category) => Number(a.name === 'Other') - Number(b.name === 'Other') || byLabel(a.name, b.name)

export type Undo = () => Promise<void>

/** A category exists because components use it. One with nothing in it is remembered here, on this device. */
const EMPTY_KEY = 'modexo:emptyCategories'

function readEmpty(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(EMPTY_KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((c) => typeof c === 'string' && c) : []
  } catch {
    return []
  }
}

export function useLibrary(onStorageError: () => void) {
  /** Null until storage has been read. */
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [empty, setEmpty] = useState(readEmpty)
  /** The same data, always current, for work that outlives a render. */
  const now = useRef({ entries: [] as Entry[], projects: [] as Project[], empty })

  const showEntries = (list: Entry[]) => {
    now.current.entries = list.sort(byNewest)
    setEntries(now.current.entries)
  }
  const showProjects = (list: Project[]) => {
    now.current.projects = list.sort(byName)
    setProjects(now.current.projects)
  }

  // Sync and the library folder read the live lists and write through these, which keep IndexedDB and the screen in
  // step. What one of them brings in is passed to the other.
  const [{ sync, folder, write, writeProjects }] = useState(() => {
    const getEntries = () => now.current.entries
    const getProjects = () => now.current.projects
    const write = async (upserts: Entry[], removed: string[]) => {
      if (upserts.length) await db.putMany(upserts)
      if (removed.length) await db.removeMany(removed)
      const map = new Map(now.current.entries.map((e) => [e.id, e]))
      for (const id of removed) map.delete(id)
      for (const e of upserts) map.set(e.id, e)
      showEntries([...map.values()])
    }
    const writeProjects = async (upserts: Project[], removed: string[]) => {
      if (upserts.length) await db.putProjects(upserts)
      if (removed.length) await db.removeProjects(removed)
      const map = new Map(now.current.projects.map((p) => [p.id, p]))
      for (const id of removed) map.delete(id)
      for (const p of upserts) map.set(p.id, p)
      showProjects([...map.values()])
    }
    let folder: FolderSync | null = null
    const sync = createSync({
      getEntries,
      getProjects,
      apply: async (u, r) => {
        await write(u, r)
        folder?.request()
      },
      applyProjects: async (u, r) => {
        await writeProjects(u, r)
        folder?.request()
      },
    })
    folder = createFolderSync({
      getEntries,
      getProjects,
      apply: write,
      applyProjects: writeProjects,
      onPulled: () => sync.request(),
    })
    return { sync, folder, write, writeProjects }
  })

  const [syncStatus, setSyncStatus] = useState(sync.status)
  useEffect(() => sync.subscribe(setSyncStatus), [sync])
  const [folderStatus, setFolderStatus] = useState(folder.status)
  useEffect(() => folder.subscribe(setFolderStatus), [folder])

  /** After a change made here: on to the folder and the sync server, whichever are on. */
  const passOn = useCallback(() => {
    sync.request()
    folder.request()
  }, [sync, folder])

  const storageError = useRef(onStorageError)
  useEffect(() => {
    Promise.all([db.getAll(), db.getProjects()])
      .then(([e, p]) => {
        // Projects first, so sync never sees components without their projects.
        showProjects(p)
        showEntries(e)
      })
      .catch(() => {
        showEntries([])
        storageError.current()
      })
  }, [])

  const loaded = entries !== null
  useEffect(() => {
    if (!loaded) return
    sync.init()
    void folder.init()
    const both = () => {
      sync.syncNow()
      folder.syncNow()
    }
    const onVisible = () => document.visibilityState === 'visible' && both()
    const onOnline = () => sync.syncNow()
    const tick = window.setInterval(onVisible, 60_000)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('focus', onVisible)
    return () => {
      clearInterval(tick)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('focus', onVisible)
    }
  }, [loaded, sync, folder])

  // ---------------------------------------------------------------- categories

  const categories = useMemo<Category[]>(() => {
    const map = new Map<string, Category>()
    // Newest first, so the first component seen is the category's cover.
    for (const e of entries ?? []) {
      if (!e.category) continue
      const c = map.get(e.category)
      if (c) c.count++
      else map.set(e.category, { name: e.category, count: 1, cover: e })
    }
    for (const name of empty) if (!map.has(name)) map.set(name, { name, count: 0, cover: null })
    return [...map.values()].sort(byCategory)
  }, [entries, empty])

  /**
   * Settles which empty categories to remember: the ones already there plus any this change may have emptied, less
   * those in use. A category never disappears from under the person working in it, only when they delete it.
   */
  const keepEmpty = useCallback((maybe: string[], drop?: string) => {
    const used = new Set(now.current.entries.map((e) => e.category))
    const next = [...new Set([...now.current.empty, ...maybe])].filter((c) => c && c !== drop && !used.has(c))
    now.current.empty = next
    setEmpty(next)
    try {
      if (next.length) localStorage.setItem(EMPTY_KEY, JSON.stringify(next))
      else localStorage.removeItem(EMPTY_KEY)
    } catch {
      /* storage blocked: empty categories last until the page closes */
    }
  }, [])

  const known = useCallback(
    () => [...new Set([...now.current.entries.map((e) => e.category), ...now.current.empty])].filter(Boolean),
    [],
  )

  /** Makes a category to put things in. Returns its settled name, or '' when nothing usable was typed. */
  const addCategory = useCallback(
    (raw: string) => {
      const name = cleanCategory(raw, known())
      if (name) keepEmpty([name])
      return name
    },
    [known, keepEmpty],
  )

  // ---------------------------------------------------------------- components

  /** Saves components, new or changed. */
  const saveEntries = useCallback(
    async (list: Entry[]) => {
      if (!list.length) return
      const before = new Map(now.current.entries.map((e) => [e.id, e]))
      await write(
        list.map((e) => {
          const prev = before.get(e.id)
          return {
            ...e,
            // Upload paths stay with media that did not change, so sync does not upload it again.
            imagePath: prev && prev.image === e.image ? prev.imagePath : '',
            thumbPath: prev && prev.thumb === e.thumb ? prev.thumbPath : '',
            clipPath: prev && e.clip && prev.clip === e.clip ? prev.clipPath : '',
            syncedAt: prev?.syncedAt,
          }
        }),
        [],
      )
      keepEmpty(list.flatMap((e) => before.get(e.id)?.category ?? []))
      requestPersistence()
      passOn()
    },
    [write, keepEmpty, passOn],
  )

  /** Files components under a category, or under none with ''. Null when they were already there. */
  const fileUnder = useCallback(
    async (ids: string[], category: string): Promise<Undo | null> => {
      const was = new Map(
        now.current.entries.filter((e) => ids.includes(e.id) && e.category !== category).map((e) => [e.id, e.category]),
      )
      if (!was.size) return null
      const move = (to: (id: string) => string) =>
        saveEntries(
          now.current.entries.filter((e) => was.has(e.id)).map((e) => ({ ...e, category: to(e.id), updatedAt: Date.now() })),
        )
      await move(() => category)
      return () => move((id) => was.get(id)!)
    },
    [saveEntries],
  )

  /** Renames a category on everything in it. Renaming it to one that exists joins the two. */
  const renameCategory = useCallback(
    async (from: string, raw: string): Promise<{ name: string; joined: boolean; undo: Undo } | null> => {
      const others = known().filter((c) => c !== from)
      const to = cleanCategory(raw, others)
      if (!to || to === from) return null
      const joined = others.includes(to)
      const ids = now.current.entries.filter((e) => e.category === from).map((e) => e.id)
      const back = await fileUnder(ids, to)
      keepEmpty([to], from)
      return {
        name: to,
        joined,
        undo: async () => {
          await back?.()
          keepEmpty([from], joined ? undefined : to)
        },
      }
    },
    [known, fileUnder, keepEmpty],
  )

  /** Deletes a category. What was in it stays in the library, filed under nothing. */
  const deleteCategory = useCallback(
    async (name: string): Promise<Undo> => {
      const ids = now.current.entries.filter((e) => e.category === name).map((e) => e.id)
      const back = await fileUnder(ids, '')
      keepEmpty([], name)
      return async () => {
        await back?.()
        keepEmpty([name])
      }
    },
    [fileUnder, keepEmpty],
  )

  // ---------------------------------------------------------------- projects

  const saveProjects = useCallback(
    async (list: Project[]) => {
      if (!list.length) return
      await writeProjects(list, [])
      passOn()
    },
    [writeProjects, passOn],
  )

  /** Applies a change to one project and stamps it as changed now. */
  const editProject = useCallback(
    async (id: string, change: (p: Project) => Project) => {
      const p = now.current.projects.find((x) => x.id === id)
      if (p) await saveProjects([{ ...change(p), updatedAt: Date.now() }])
    },
    [saveProjects],
  )

  const addToProject = useCallback(
    async (projectId: string, entryId: string, note = '') => {
      const p = now.current.projects.find((x) => x.id === projectId)
      if (!p || p.items.some((i) => i.entryId === entryId)) return
      await editProject(projectId, (x) => ({ ...x, items: [...x.items, { entryId, note, addedAt: Date.now() }] }))
    },
    [editProject],
  )

  const deleteProject = useCallback(
    async (id: string): Promise<Undo | null> => {
      const p = now.current.projects.find((x) => x.id === id)
      if (!p) return null
      await db.putTombstones([{ id, updatedAt: Date.now(), synced: false, kind: 'project' }])
      await writeProjects([], [id])
      passOn()
      return async () => {
        await db.removeTombstones([id])
        await saveProjects([{ ...p, syncedAt: undefined, updatedAt: Date.now() }])
      }
    },
    [writeProjects, saveProjects, passOn],
  )

  const deleteEntry = useCallback(
    async (id: string): Promise<Undo | null> => {
      const entry = now.current.entries.find((e) => e.id === id)
      if (!entry) return null
      const at = Date.now()
      const inside = now.current.projects.filter((p) => p.items.some((i) => i.entryId === id))
      await db.putTombstones([{ id, updatedAt: at, synced: false }])
      await write([], [id])
      keepEmpty([entry.category])
      await saveProjects(inside.map((p) => ({ ...p, items: p.items.filter((i) => i.entryId !== id), updatedAt: at })))
      passOn()
      return async () => {
        await db.removeTombstones([id])
        // Saved as new, so sync uploads its media again: the server drops a deleted component's.
        await saveEntries([{ ...entry, updatedAt: Date.now() }])
        for (const p of inside) await addToProject(p.id, id, p.items.find((i) => i.entryId === id)!.note)
      }
    },
    [write, keepEmpty, saveProjects, saveEntries, addToProject, passOn],
  )

  // ---------------------------------------------------------------- backup files

  /** Merges a backup file in: newer edits win and nothing is deleted. */
  const importFile = useCallback(
    async (file: File) => {
      const incoming = await readLibrary(file)
      const e = merge(now.current.entries, incoming.entries)
      const p = merge(now.current.projects, incoming.projects)
      if (e.toWrite.length) await write(e.toWrite, [])
      if (p.toWrite.length) await writeProjects(p.toWrite, [])
      keepEmpty([])
      requestPersistence()
      passOn()
      return { added: e.added, updated: e.updated, skipped: e.skipped, projects: p.added }
    },
    [write, writeProjects, keepEmpty, passOn],
  )

  return {
    entries,
    projects,
    categories,
    sync,
    syncStatus,
    folder,
    folderStatus,
    known,
    addCategory,
    renameCategory,
    deleteCategory,
    saveEntries,
    fileUnder,
    deleteEntry,
    saveProjects,
    editProject,
    addToProject,
    deleteProject,
    importFile,
  }
}

export type Library = ReturnType<typeof useLibrary>
