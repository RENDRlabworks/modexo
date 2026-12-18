import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { Entry, Project } from './types'
import * as db from './db'
import { downloadBlob, exportLibrary, merge, readLibrary } from './archive'
import { CARD_RATIO, domainOf, normalizeUrl } from './media'
import { Card } from './components/Card'
import { Detail } from './components/Detail'
import { EntryForm } from './components/EntryForm'
import { ProjectForm } from './components/ProjectForm'
import { COMPONENT_TYPES, typeLabel } from './taxonomy'
import { Menu, type Theme } from './components/Menu'
import { Toasts, type ToastMsg } from './components/Toast'
import { SyncButton } from './components/SyncButton'
import { SignIn } from './components/SignIn'
import { Brand, ProjectList, Sidebar } from './components/Sidebar'
import { FilterGroups, NO_FILTERS, filterCount, type Facet, type FilterGroup, type Filters } from './components/FilterGroups'
import { Masonry } from './components/Masonry'
import { ProjectHeader } from './components/ProjectHeader'
import { TabBar } from './components/TabBar'
import { BackupNudge } from './components/BackupNudge'
import { CommandPalette, type Command } from './components/CommandPalette'
import { SearchTips } from './components/SearchTips'
import { Sheet } from './components/Sheet'
import { createSync, type SyncStatus } from './sync'
import { createFolderSync, folderOn, folderSupported, type FolderStatus, type FolderSync } from './folder'
import { FolderSheet } from './components/FolderSheet'
import { parseQuery, search, type Result } from './search'
import type { Draft, MergeParts } from './draft'
import * as ext from './extension'
import { InboxSheet } from './components/InboxSheet'
import { lastBackup, recordBackup, recordNudge, requestPersistence, shouldNudge } from './protection'
import {
  ContrastIcon,
  DownloadIcon,
  FolderIcon,
  GridIcon,
  ImageIcon,
  PlusIcon,
  SearchIcon,
  SlidersIcon,
  SyncIcon,
  UploadIcon,
  XIcon,
  PanelIcon,
  InboxIcon,
  SparkleIcon,
  CodeIcon,
} from './components/Icons'
import { AiSettingsSheet } from './components/AiSettings'
import { entryZip, estimateTokens, formatTokens, projectBundle, projectZip, type ProjectPart } from './bundle'
import { copyText } from './clipboard'
import { ruleFill } from './autofill'
import { entryFromCapture } from './oneclick'

type SheetState =
  /** captureId: the extension inbox item this form came from, removed from the inbox once saved. */
  | { mode: 'add'; draft?: Draft; captureId?: string; projectId?: string }
  /** merge: captured parts being added to this entry. */
  | { mode: 'edit'; id: string; merge?: MergeParts; captureId?: string; projectId?: string }
  | { mode: 'inbox' }
  | { mode: 'signin' }
  /** New project when id is missing. addEntryId puts that entry in the new project. */
  | { mode: 'project'; id?: string; addEntryId?: string }
  /** Phone only: project picker and filters. */
  | { mode: 'projects' }
  | { mode: 'filters' }
  | { mode: 'ai' }
  | { mode: 'folder' }
  | null

const THEME_KEY = 'modexo:theme'
const THEME_COLORS = { light: '#fafafa', dark: '#09090b' }
const SIZE_KEY = 'modexo:cardSize'
/** Card column widths for the size slider, in CSS pixels. */
const SIZE_MIN = 180
const SIZE_MAX = 440
const GRID_GAP = 16
/** Caption height under each card image, used to balance masonry columns. */
const CAPTION_H = 46
/** The search hint under a card's caption: place and matching line. */
const HIT_H = 44

/** Dark is the default; light and system are opt in. Stored as 'dark' | 'light' | 'system'. */
function readTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY)
    if (t === 'light' || t === 'system') return t
  } catch {
    /* storage blocked */
  }
  return 'dark'
}

function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const scheme = m.media.includes('light') ? 'light' : 'dark'
    m.content = THEME_COLORS[t === 'system' ? scheme : t]
  })
  try {
    if (t === 'dark') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, t)
  } catch {
    /* storage blocked */
  }
}

function readSize(): number {
  try {
    const n = Number(localStorage.getItem(SIZE_KEY))
    if (n >= SIZE_MIN && n <= SIZE_MAX) return n
  } catch {
    /* storage blocked */
  }
  return 260
}

const ratioOf = () => CARD_RATIO

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const RAIL_KEY = 'modexo:rail'
const readRail = () => {
  try {
    return localStorage.getItem(RAIL_KEY) === '1'
  } catch {
    return false
  }
}
const isDesktop = () => matchMedia('(min-width: 1024px)').matches

const byNewest = (a: Entry, b: Entry) => b.createdAt - a.createdAt
const byName = (a: Project, b: Project) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'project'

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

export default function App() {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [activeProject, setActiveProject] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [cardSize, setCardSize] = useState(readSize)
  const [palette, setPalette] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)
  const [sheet, setSheet] = useState<SheetState>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [closeSignal, setCloseSignal] = useState(0)
  const [toasts, setToasts] = useState<ToastMsg[]>([])
  const [theme, setTheme] = useState<Theme>(readTheme)
  const [freshId, setFreshId] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [nudge, setNudge] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const sideSearchRef = useRef<HTMLInputElement>(null)
  const [rail, setRailState] = useState(readRail)
  const setRail = useCallback((v: boolean) => {
    setRailState(v)
    try {
      if (v) localStorage.setItem(RAIL_KEY, '1')
      else localStorage.removeItem(RAIL_KEY)
    } catch {
      /* storage blocked */
    }
  }, [])
  const railRef = useRef(rail)
  railRef.current = rail
  const pendingTag = useRef<string | null>(null)
  const pendingProject = useRef<string | null>(null)
  const state = useRef({ detailId, sheet, entries, projects, palette })
  state.current = { detailId, sheet, entries, projects, palette }

  // Sync and the library folder read the live list and write through apply, which keeps IndexedDB and state in
  // step. Changes one brings in are passed to the other.
  const [{ sync, folder }] = useState(() => {
    const getEntries = () => state.current.entries ?? []
    const getProjects = () => state.current.projects
    const apply = async (upserts: Entry[], removed: string[]) => {
      if (upserts.length) await db.putMany(upserts)
      if (removed.length) await db.removeMany(removed)
      const map = new Map((state.current.entries ?? []).map((e) => [e.id, e]))
      for (const id of removed) map.delete(id)
      for (const e of upserts) map.set(e.id, e)
      const next = Array.from(map.values()).sort(byNewest)
      state.current.entries = next
      setEntries(next)
    }
    const applyProjects = async (upserts: Project[], removed: string[]) => {
      if (upserts.length) await db.putProjects(upserts)
      if (removed.length) await db.removeProjects(removed)
      const map = new Map(state.current.projects.map((p) => [p.id, p]))
      for (const id of removed) map.delete(id)
      for (const p of upserts) map.set(p.id, p)
      const next = Array.from(map.values()).sort(byName)
      state.current.projects = next
      setProjects(next)
    }
    let folder: FolderSync | null = null
    const sync = createSync({
      getEntries,
      getProjects,
      apply: async (u, r) => {
        await apply(u, r)
        folder?.request()
      },
      applyProjects: async (u, r) => {
        await applyProjects(u, r)
        folder?.request()
      },
    })
    folder = createFolderSync({ getEntries, getProjects, apply, applyProjects, onPulled: () => sync.request() })
    return { sync, folder }
  })
  /** After a local change: save it to the folder and the sync server, whichever are on. */
  const requestSync = useCallback(() => {
    sync.request()
    folder.request()
  }, [sync, folder])
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(sync.status)
  useEffect(() => sync.subscribe(setSyncStatus), [sync])
  const [folderStatus, setFolderStatus] = useState<FolderStatus>(folder.status)
  useEffect(() => folder.subscribe(setFolderStatus), [folder])

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const toast = useCallback(
    (text: string, tone?: 'error', action?: ToastMsg['action']) => {
      const id = Date.now() + Math.random()
      // A toast with an action stays until it is used or dismissed, and newer toasts don't push it out.
      setToasts((t) => [...t.filter((x) => x.action), ...t.filter((x) => !x.action).slice(-2), { id, text, tone, action }].sort((a, b) => a.id - b.id))
      if (!action) setTimeout(() => dismissToast(id), tone === 'error' ? 5000 : 2600)
    },
    [dismissToast],
  )

  useEffect(() => {
    Promise.all([db.getAll(), db.getProjects()])
      .then(([e, p]) => {
        // Projects first, so sync never sees entries without their projects.
        state.current.projects = p.sort(byName)
        setProjects(state.current.projects)
        setEntries(e)
      })
      .catch(() => {
        setEntries([])
        toast('Storage is not available in this browser window, so entries will not be kept.', 'error')
      })
  }, [toast])

  useEffect(() => applyTheme(theme), [theme])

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
    const tick = window.setInterval(() => document.visibilityState === 'visible' && both(), 60_000)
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

  useEffect(() => {
    document.documentElement.classList.toggle('is-locked', !!(detailId || sheet || palette))
  }, [detailId, sheet, palette])

  useEffect(() => {
    try {
      localStorage.setItem(SIZE_KEY, String(cardSize))
    } catch {
      /* storage blocked */
    }
  }, [cardSize])

  const allTags = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of entries ?? []) for (const t of e.tags) m.set(t, (m.get(t) ?? 0) + 1)
    return Array.from(m.keys()).sort((a, b) => m.get(b)! - m.get(a)! || a.localeCompare(b))
  }, [entries])
  const allTech = useMemo(() => Array.from(new Set((entries ?? []).flatMap((e) => e.tech))).sort(), [entries])

  const projectCounts = useMemo(() => {
    const ids = new Set((entries ?? []).map((e) => e.id))
    return new Map(projects.map((p) => [p.id, p.items.filter((i) => ids.has(i.entryId)).length]))
  }, [entries, projects])
  const project = activeProject ? projects.find((p) => p.id === activeProject) : undefined

  useEffect(() => {
    // Leave a project view whose project was deleted, here or on another device.
    if (activeProject && !projects.some((p) => p.id === activeProject)) setActiveProject(null)
  }, [activeProject, projects])

  // Entries in view before filters and search: the whole library, or the open project.
  const scope = useMemo(() => {
    const list = entries ?? []
    if (!project) return list
    // Inside a project, show its components, most recently added first.
    const added = new Map(project.items.map((i) => [i.entryId, i.addedAt]))
    return list.filter((e) => added.has(e.id)).sort((a, b) => added.get(b.id)! - added.get(a.id)!)
  }, [entries, project])

  // Filter options with counts, taken from what is in view, most used first.
  const facets = useMemo<Record<FilterGroup, Facet[]>>(() => {
    const count = (values: (e: Entry) => string[]) => {
      const m = new Map<string, number>()
      for (const e of scope) for (const v of values(e)) m.set(v, (m.get(v) ?? 0) + 1)
      return m
    }
    const byCount = (m: Map<string, number>, label: (id: string) => string) =>
      Array.from(m, ([id, n]) => ({ id, label: label(id), count: n })).sort(
        (a, b) => b.count - a.count || a.label.localeCompare(b.label),
      )
    const types = count((e) => (e.type ? [e.type] : []))
    return {
      // Types keep the fixed list's order so the group reads the same every time.
      types: COMPONENT_TYPES.filter((t) => types.has(t.id)).map((t) => ({
        id: t.id,
        label: t.label,
        count: types.get(t.id)!,
      })),
      tech: byCount(
        count((e) => e.tech),
        (id) => id,
      ),
      tags: byCount(
        count((e) => e.tags),
        (id) => id,
      ),
    }
  }, [scope])

  useEffect(() => {
    // Drop filters that no longer match anything in view.
    setFilters((f) => {
      const keep = (g: FilterGroup) => f[g].filter((id) => facets[g].some((x) => x.id === id))
      const next = { types: keep('types'), tech: keep('tech'), tags: keep('tags') }
      return filterCount(next) === filterCount(f) ? f : next
    })
  }, [facets])

  const toggleFilter = useCallback((g: FilterGroup, id: string) => {
    setFilters((f) => ({ ...f, [g]: f[g].includes(id) ? f[g].filter((x) => x !== id) : [...f[g], id] }))
  }, [])

  // Typing stays responsive on big libraries: the grid catches up with the query a beat later.
  const deferredQuery = useDeferredValue(query)
  const parsed = useMemo(() => parseQuery(deferredQuery), [deferredQuery])
  const searching = parsed.terms.length > 0
  // Types match any selected (an entry has one type); tech and tags must all match.
  const check = useCallback(
    (e: Entry): Result | null =>
      (!filters.types.length || filters.types.includes(e.type)) &&
      filters.tech.every((t) => e.tech.includes(t)) &&
      filters.tags.every((t) => e.tags.includes(t))
        ? search(e, parsed)
        : null,
    [filters, parsed],
  )
  const passes = useCallback((e: Entry) => !!check(e), [check])
  const { visible, results } = useMemo(() => {
    const results = new Map<string, Result>()
    const list = scope.filter((e) => {
      const r = check(e)
      if (r) results.set(e.id, r)
      return !!r
    })
    // Free-text searches list the best matches first; filters alone keep the usual order.
    if (parsed.ranked) list.sort((a, b) => results.get(b.id)!.score - results.get(a.id)!.score)
    return { visible: list, results }
  }, [scope, check, parsed])
  const hitHeight = useCallback((e: Entry) => (results.get(e.id)?.hit ? HIT_H : 0), [results])
  const activeFilters = filterCount(filters)
  const filtering = searching || activeFilters > 0
  const scopeCount = scope.length
  const clearFilters = useCallback(() => {
    setFilters(NO_FILTERS)
    setQuery('')
  }, [])
  const goHome = useCallback(() => {
    setActiveProject(null)
    setFilters(NO_FILTERS)
    setQuery('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])
  const openProject = useCallback((id: string | null) => {
    setActiveProject(id)
    window.scrollTo({ top: 0 })
  }, [])

  /** Writes projects to IndexedDB and state, and asks sync to push them. */
  const writeProjects = useCallback(
    async (changed: Project[]) => {
      if (!changed.length) return
      await db.putProjects(changed)
      const map = new Map(state.current.projects.map((p) => [p.id, p]))
      for (const p of changed) map.set(p.id, p)
      const next = Array.from(map.values()).sort(byName)
      state.current.projects = next
      setProjects(next)
      requestSync()
    },
    [sync],
  )

  /** Applies an edit to one project and stamps it as changed now. */
  const editProject = useCallback(
    async (id: string, fn: (p: Project) => Project) => {
      const cur = state.current.projects.find((p) => p.id === id)
      if (!cur) return
      await writeProjects([{ ...fn(cur), updatedAt: Date.now() }])
    },
    [writeProjects],
  )

  const addToProject = useCallback(
    (projectId: string, entryId: string) =>
      editProject(projectId, (p) =>
        p.items.some((i) => i.entryId === entryId)
          ? p
          : { ...p, items: [...p.items, { entryId, note: '', addedAt: Date.now() }] },
      ),
    [editProject],
  )

  const openAdd = useCallback((draft?: Draft) => {
    if (state.current.sheet) return
    setSheet({ mode: 'add', draft })
  }, [])

  // The browser extension, when installed: its inbox of captures waiting to be added.
  const [extVersion, setExtVersion] = useState<string | null>(null)
  const [inbox, setInbox] = useState<ext.CaptureSummary[]>([])
  const refreshInbox = useCallback(() => {
    ext.listInbox().then(setInbox, () => {})
  }, [])

  /** Opens the inbox, unless a form is open: that one is finished first. */
  const showInbox = useCallback(() => {
    refreshInbox()
    const open = state.current.sheet
    if (open && open.mode !== 'inbox') toast('Finish the open form first. Your captures wait in Inbox.')
    else setSheet({ mode: 'inbox' })
  }, [refreshInbox, toast])

  const reviewCapture = useCallback(
    async (id: string) => {
      const open = state.current.sheet
      if (open && open.mode !== 'inbox') {
        toast('Finish the open form first. The capture waits in Inbox.')
        return
      }
      try {
        const c = await ext.getCapture(id)
        setSheet({
          mode: 'add',
          captureId: id,
          // Picked under "Save to" in the extension.
          projectId: c.project?.id,
          draft: {
            image: c.image ?? undefined,
            clip: c.clip ?? undefined,
            url: c.url,
            name: c.name || ext.cleanTitle(c.title),
            files: c.files,
            dependencies: c.dependencies,
            installCommand: c.installCommand,
            reference: c.reference,
          },
        })
      } catch (err) {
        toast((err as Error).message, 'error')
        refreshInbox()
      }
    },
    [toast, refreshInbox],
  )

  useEffect(() => {
    let live = true
    const off = ext.subscribe((e) => {
      if (e.type === 'changed') refreshInbox()
      else if (e.type === 'inbox') showInbox()
      else reviewCapture(e.id)
    })
    ext.connect().then((v) => {
      if (!live || !v) return
      setExtVersion(v)
      refreshInbox()
      // The extension opens the app at #review=<id> or #inbox when no Modexo tab was open.
      const hash = location.hash
      const m = hash.match(/^#review=([\w-]+)$/)
      if (m || hash === '#inbox') history.replaceState(history.state, '', location.pathname + location.search)
      if (m) reviewCapture(m[1])
      else if (hash === '#inbox') showInbox()
    })
    return () => {
      live = false
      off()
    }
  }, [refreshInbox, reviewCapture, showInbox])

  // The extension offers the projects under "Save to", so it hears about them whenever they change.
  const projectKey = projects.map((p) => `${p.id}\u0000${p.name}`).join('\u0001')
  useEffect(() => {
    if (!extVersion) return
    const list = state.current.projects.map((p) => ({ id: p.id, name: p.name || 'Untitled project' }))
    ext.shareProjects(list).catch(() => {})
  }, [extVersion, projectKey])

  const settleCapture = useCallback(
    (id: string | undefined) => {
      if (!id) return
      ext.removeCapture(id).then(refreshInbox, () =>
        toast('Saved, but the capture is still in Inbox. Discard it there.', 'error'),
      )
    },
    [refreshInbox, toast],
  )

  const openDetail = useCallback((id: string) => {
    setDetailId(id)
    history.pushState({ modexo: 'detail' }, '')
  }, [])

  const requestClose = useCallback(() => {
    if (history.state?.modexo === 'detail') history.back()
    else setCloseSignal((n) => n + 1)
  }, [])

  useEffect(() => {
    const onPop = () => {
      if (state.current.sheet) setSheet(null)
      if (state.current.detailId) setCloseSignal((n) => n + 1)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const onDetailClosed = useCallback(
    (deleted: boolean) => {
      const id = state.current.detailId
      setDetailId(null)
      if (history.state?.modexo === 'detail') history.back()
      if (pendingTag.current) {
        setFilters({ ...NO_FILTERS, tags: [pendingTag.current] })
        setQuery('')
        pendingTag.current = null
        window.scrollTo({ top: 0 })
      }
      if (pendingProject.current) {
        setActiveProject(pendingProject.current)
        setFilters(NO_FILTERS)
        setQuery('')
        pendingProject.current = null
        window.scrollTo({ top: 0 })
      }
      if (deleted && id) {
        db.removeMany([id])
          .then(() => db.putTombstones([{ id, updatedAt: Date.now(), synced: false }]))
          .then(async () => {
            setEntries((list) => (list ?? []).filter((e) => e.id !== id))
            const now = Date.now()
            await writeProjects(
              state.current.projects
                .filter((p) => p.items.some((i) => i.entryId === id))
                .map((p) => ({ ...p, items: p.items.filter((i) => i.entryId !== id), updatedAt: now })),
            )
            toast('Entry deleted')
            requestSync()
          })
          .catch(() => toast('Could not delete this entry.', 'error'))
      }
    },
    [toast, sync, writeProjects],
  )

  const saveEntry = useCallback(
    /** `quiet` saves come from the extension on their own: they get the toast given and never join the open project. */
    async (input: Entry, intoId?: string, quiet?: { toast: (into?: Project) => string; action?: ToastMsg['action'] }) => {
      // Keep upload paths for media that did not change, so sync does not upload it again.
      const prev = (state.current.entries ?? []).find((e) => e.id === input.id)
      const entry: Entry = {
        ...input,
        imagePath: prev && prev.image === input.image ? prev.imagePath : '',
        thumbPath: prev && prev.thumb === input.thumb ? prev.thumbPath : '',
        clipPath: prev && input.clip && prev.clip === input.clip ? prev.clipPath : '',
        syncedAt: prev?.syncedAt,
      }
      await db.put(entry)
      requestPersistence()
      const added = !(state.current.entries ?? []).some((e) => e.id === entry.id)
      setEntries((list) => {
        const cur = list ?? []
        return cur.some((e) => e.id === entry.id) ? cur.map((e) => (e.id === entry.id ? entry : e)) : [entry, ...cur]
      })
      // A project picked in the extension, else the project open while adding, gets the component too.
      const picked = intoId ? state.current.projects.find((p) => p.id === intoId) : undefined
      const into = picked ?? (added && project && !quiet ? project : undefined)
      if (into) await addToProject(into.id, entry.id)
      if (added) {
        if (!passes(entry)) {
          setFilters(NO_FILTERS)
          setQuery('')
        }
        setFreshId(entry.id)
        setTimeout(() => setFreshId((f) => (f === entry.id ? null : f)), 1400)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
      toast(
        quiet
          ? quiet.toast(into)
          : into
            ? added
              ? `Added to library and ${into.name}`
              : `Saved and added to ${into.name}`
            : added
              ? 'Added to library'
              : 'Changes saved',
        undefined,
        quiet?.action,
      )
      requestSync()
    },
    [passes, toast, sync, project, addToProject],
  )

  /** Puts back an entry as it was before a save from the extension replaced its code. */
  const undoReplace = useCallback(
    async (saved: Entry, before: Entry) => {
      const cur = (state.current.entries ?? []).find((e) => e.id === saved.id)
      if (!cur || cur.updatedAt !== saved.updatedAt) {
        toast(`${saved.name} was edited after the update, so Undo was skipped to keep those edits.`, 'error')
        return
      }
      await saveEntry({ ...before, updatedAt: Date.now() }, undefined, { toast: () => `Put ${before.name} back as it was` })
    },
    [saveEntry, toast],
  )

  // One-click saves from the extension join the library as soon as Modexo sees them, with no review.
  // One that fails stays in Inbox to add by hand, and isn't tried again until the page reloads.
  const imported = useRef(new Set<string>())
  const entriesReady = entries !== null
  useEffect(() => {
    if (!entriesReady) return
    const due = inbox.filter((c) => c.auto && !imported.current.has(c.id))
    if (!due.length) return
    due.forEach((c) => imported.current.add(c.id))
    ;(async () => {
      for (const s of due) {
        try {
          const c = await ext.getCapture(s.id)
          const made = await entryFromCapture(c, state.current.entries ?? [])
          if (made) {
            const { entry, updated, replaced } = made
            const what = replaced ? `Replaced the code on ${entry.name}` : `Updated ${entry.name}`
            await saveEntry(entry, c.retakeOf ? undefined : c.project?.id, {
              toast: (into) =>
                c.retakeOf
                  ? `New thumbnail for ${entry.name}`
                  : updated
                    ? into
                      ? `${what} and added it to ${into.name}`
                      : what
                    : into
                      ? `Added ${entry.name} to your library and ${into.name}`
                      : `Added ${entry.name} to your library`,
              // Saving a page again replaces code that may have been edited here, so it can be undone.
              action: replaced && { label: 'Undo', run: () => undoReplace(entry, replaced) },
            })
          }
          await ext.removeCapture(s.id)
        } catch (err) {
          toast(`${s.name || 'A capture'} could not be added on its own, so it waits in Inbox. ${(err as Error).message}`, 'error')
        }
      }
      refreshInbox()
    })()
  }, [inbox, entriesReady, saveEntry, toast, refreshInbox, undoReplace])

  /** Runs the rules over the whole library and fills fields that are still empty. */
  const fillMissing = useCallback(async () => {
    const now = Date.now()
    const changed: Entry[] = []
    for (const e of state.current.entries ?? []) {
      const r = ruleFill({
        name: e.name,
        sourceUrl: e.sourceUrl,
        tags: e.tags,
        files: e.files,
        dependencies: e.dependencies,
        installCommand: e.installCommand,
        reference: e.reference,
      })
      const next: Entry = {
        ...e,
        name: e.name || r.name,
        type: e.type || r.type,
        tech: e.tech.length ? e.tech : r.tech,
        dependencies: e.dependencies.length ? e.dependencies : r.dependencies,
        license: e.license === 'unknown' && r.license ? r.license : e.license,
      }
      const same =
        next.name === e.name &&
        next.type === e.type &&
        next.tech === e.tech &&
        next.dependencies === e.dependencies &&
        next.license === e.license
      if (!same) changed.push({ ...next, updatedAt: now })
    }
    if (!changed.length) {
      toast('Nothing to fill in. The rules found no gaps they can fill.')
      return
    }
    try {
      for (const e of changed) await db.put(e)
    } catch (err) {
      toast(`Could not save: ${(err as Error).message}`, 'error')
      return
    }
    const byId = new Map(changed.map((e) => [e.id, e]))
    setEntries((list) => (list ?? []).map((e) => byId.get(e.id) ?? e))
    toast(`Filled in details on ${changed.length} ${changed.length === 1 ? 'entry' : 'entries'}`)
    requestSync()
  }, [toast, sync])

  const saveProject = useCallback(
    async (fields: Pick<Project, 'name' | 'link' | 'notes'>) => {
      const s = state.current.sheet
      if (s?.mode !== 'project') return
      if (s.id) {
        await editProject(s.id, (p) => ({ ...p, ...fields }))
        toast('Project saved')
        return
      }
      const now = Date.now()
      const created: Project = {
        id: db.newId(),
        createdAt: now,
        updatedAt: now,
        ...fields,
        items: s.addEntryId ? [{ entryId: s.addEntryId, note: '', addedAt: now }] : [],
      }
      await writeProjects([created])
      requestPersistence()
      if (!s.addEntryId) {
        setActiveProject(created.id)
        setFilters(NO_FILTERS)
        setQuery('')
      }
      toast(s.addEntryId ? `Added to ${created.name}` : 'Project created')
    },
    [editProject, writeProjects, toast],
  )

  const deleteProject = useCallback(
    async (id: string) => {
      const now = Date.now()
      await db.removeProjects([id])
      await db.putTombstones([{ id, updatedAt: now, synced: false, kind: 'project' }])
      const next = state.current.projects.filter((p) => p.id !== id)
      state.current.projects = next
      setProjects(next)
      if (activeProject === id) setActiveProject(null)
      toast('Project deleted. Its components are still in your library.')
      requestSync()
    },
    [activeProject, toast, sync],
  )

  /** Hands a file to the share sheet on phones, or downloads it. Resolves false when the person cancels. */
  const saveFile = useCallback(async (file: File, title: string) => {
    const coarse = matchMedia('(pointer: coarse)').matches
    if (coarse && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title })
        return true
      } catch (err) {
        if ((err as Error).name === 'AbortError') return false
      }
    }
    downloadBlob(file, file.name)
    return true
  }, [])

  /** Exports the whole library, or one project with only its components. */
  const doExport = useCallback(
    async (projectId?: string) => {
      const only = projectId ? projects.find((p) => p.id === projectId) : undefined
      const ids = only ? new Set(only.items.map((i) => i.entryId)) : null
      const list = ids ? (entries ?? []).filter((e) => ids.has(e.id)) : (entries ?? [])
      if (!list.length) return
      const blob = exportLibrary(list, only ? [only] : projects)
      const date = new Date().toISOString().slice(0, 10)
      const name = only ? `modexo-${slug(only.name)}-${date}.modexo` : `modexo-${date}.modexo`
      const file = new File([blob], name, { type: 'application/octet-stream' })
      // Only a whole-library export counts as a backup.
      const done = () => {
        if (only) return
        recordBackup(list.length)
        setNudge(false)
      }
      if (!(await saveFile(file, only ? `Modexo project: ${only.name}` : 'Modexo library'))) return
      done()
      toast(`Exported ${list.length} ${list.length === 1 ? 'entry' : 'entries'}`)
    },
    [entries, projects, toast, saveFile],
  )

  // ---------------------------------------------------------------- Copy for AI

  /** A project's components in project order, with their notes. */
  const partsOf = useCallback(
    (p: Project): ProjectPart[] => {
      const byId = new Map((entries ?? []).map((e) => [e.id, e]))
      return p.items.flatMap((i) => {
        const entry = byId.get(i.entryId)
        return entry ? [{ entry, note: i.note }] : []
      })
    },
    [entries],
  )

  const copyProject = useCallback(
    async (p: Project) => {
      const parts = partsOf(p)
      if (!parts.length) return
      const text = projectBundle(p, parts)
      if (!(await copyText(text))) {
        toast('Copy failed. Try Download for AI instead.', 'error')
        return
      }
      const tokens = estimateTokens(text)
      const what = `${parts.length} ${parts.length === 1 ? 'component' : 'components'}`
      toast(
        tokens > 100_000
          ? `Copied ${what}, about ${formatTokens(tokens)} tokens. That is a lot for one chat; Download for AI keeps it in files.`
          : `Copied ${what} for AI, about ${formatTokens(tokens)} tokens`,
      )
    },
    [partsOf, toast],
  )

  const downloadForAi = useCallback(
    async (what: { entry: Entry } | { project: Project }) => {
      try {
        const { blob, name } =
          'entry' in what ? await entryZip(what.entry) : await projectZip(what.project, partsOf(what.project))
        const file = new File([blob], name, { type: 'application/zip' })
        if (await saveFile(file, name)) toast('Saved a folder for AI: a README, screenshots and code')
      } catch (err) {
        toast(`Could not build the folder: ${(err as Error).message}`, 'error')
      }
    },
    [partsOf, saveFile, toast],
  )

  const doImport = useCallback(
    async (file: File) => {
      try {
        const incoming = await readLibrary(file)
        const result = merge(entries ?? [], incoming.entries)
        const projResult = merge(state.current.projects, incoming.projects)
        if (result.toWrite.length) await db.putMany(result.toWrite)
        await writeProjects(projResult.toWrite)
        setEntries(await db.getAll())
        requestPersistence()
        if (result.toWrite.length) requestSync()
        const parts = [
          result.added && `${result.added} new`,
          result.updated && `${result.updated} updated`,
          result.skipped && `${result.skipped} already up to date`,
          projResult.added && `${projResult.added} ${projResult.added === 1 ? 'project' : 'projects'}`,
        ].filter(Boolean)
        toast(parts.length ? `Imported: ${parts.join(', ')}` : 'That library file is empty.')
      } catch (err) {
        toast((err as Error).message || 'Import failed.', 'error')
      }
    },
    [entries, toast, sync, writeProjects],
  )

  const chooseFolder = useCallback(async () => {
    try {
      const name = await folder.choose()
      if (name) toast(`Saving your library to ${name}`)
    } catch (err) {
      toast(`Could not use that folder. ${(err as Error)?.message ?? ''}`.trim(), 'error')
    }
  }, [folder, toast])
  const allowFolder = useCallback(async () => {
    try {
      if (!(await folder.allow())) toast('Modexo needs access to the folder to keep saving to it.', 'error')
    } catch {
      toast('Modexo needs access to the folder to keep saving to it.', 'error')
    }
  }, [folder, toast])
  const onFolderButton = useCallback(() => {
    if (folder.status.state === 'needs-permission') void allowFolder()
    else setSheet({ mode: 'folder' })
  }, [folder, allowFolder])

  const onSyncButton = useCallback(() => {
    const s = sync.status.state
    if (s === 'signed-out') setSheet({ mode: 'signin' })
    else if (s === 'unconfigured') toast('Sync is not set up on the server yet. Add a passcode in Vercel first.', 'error')
    else sync.syncNow()
  }, [sync, toast])

  // Paste an image or a link anywhere to start a new entry.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (state.current.sheet || state.current.detailId || state.current.palette || isTyping(e.target)) return
      const data = e.clipboardData
      if (!data) return
      const img = Array.from(data.files).find((f) => f.type.startsWith('image/'))
      if (img) {
        e.preventDefault()
        openAdd({ image: img })
        return
      }
      const url = normalizeUrl(data.getData('text/plain'))
      if (url) {
        e.preventDefault()
        openAdd({ url })
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
        // The command menu opens from anywhere except over a form.
        if (state.current.sheet) return
        e.preventDefault()
        setPalette((p) => !p)
        return
      }
      if (e.key === '\\' && (e.metaKey || e.ctrlKey) && !state.current.sheet && isDesktop()) {
        e.preventDefault()
        setRail(!railRef.current)
        return
      }
      if (state.current.sheet || state.current.detailId || state.current.palette || isTyping(e.target)) return
      if (e.key === '/' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        searchRef.current?.focus()
      }
      if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey && isDesktop()) {
        e.preventDefault()
        setRail(false)
        sideSearchRef.current?.focus()
      }
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('keydown', onKey)
    }
  }, [openAdd])

  // Drop an image on the page to start a new entry.
  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
    const enter = (e: DragEvent) => {
      if (!hasFiles(e) || state.current.sheet || state.current.detailId) return
      depth++
      setDragging(true)
    }
    const leave = () => {
      depth = Math.max(0, depth - 1)
      if (!depth) setDragging(false)
    }
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const drop = (e: DragEvent) => {
      depth = 0
      setDragging(false)
      if (!hasFiles(e)) return
      e.preventDefault()
      if (state.current.sheet || state.current.detailId) return
      const img = Array.from(e.dataTransfer!.files).find((f) => f.type.startsWith('image/'))
      if (img) openAdd({ image: img })
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [openAdd])

  const detailEntry = detailId ? entries?.find((e) => e.id === detailId) : undefined
  const editEntry = sheet?.mode === 'edit' ? entries?.find((e) => e.id === sheet.id) : undefined
  const editProjectTarget = sheet?.mode === 'project' && sheet.id ? projects.find((p) => p.id === sheet.id) : undefined
  const copyError = useCallback(() => toast('Copy failed. Select the text and copy it by hand.', 'error'), [toast])

  const signedIn = ['synced', 'syncing', 'offline', 'error'].includes(syncStatus.state)

  // Past 25 entries with no sync and no recent backup, suggest one: once, then at most monthly.
  const entryCount = entries?.length ?? 0
  const inFolder = folderOn(folderStatus)
  const syncKnown = syncStatus.state !== 'checking' && folderStatus.state !== 'checking'
  useEffect(() => {
    if (!syncKnown || nudge || !shouldNudge(entryCount, signedIn || inFolder)) return
    recordNudge()
    setNudge(true)
  }, [entryCount, signedIn, inFolder, syncKnown, nudge])
  const tab = sheet?.mode === 'projects' ? 'projects' : searchFocused ? 'search' : 'library'

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      { id: 'add', group: 'Actions', label: 'Add component', icon: <PlusIcon />, run: () => openAdd() },
      { id: 'new-project', group: 'Actions', label: 'New project', icon: <FolderIcon />, run: () => setSheet({ mode: 'project' }) },
      { id: 'all', group: 'Actions', label: 'Show all components', icon: <GridIcon />, run: goHome },
      {
        id: 'export',
        group: 'Actions',
        label: 'Export library',
        keywords: 'backup download',
        icon: <DownloadIcon />,
        run: () => doExport(),
      },
      {
        id: 'import',
        group: 'Actions',
        label: 'Import library',
        keywords: 'restore upload backup',
        icon: <UploadIcon />,
        run: () => importRef.current?.click(),
      },
      ...(signedIn
        ? [{ id: 'sync', group: 'Actions', label: 'Sync now', icon: <SyncIcon />, run: () => sync.syncNow() }]
        : []),
      ...(folderSupported()
        ? [
            {
              id: 'folder',
              group: 'Actions',
              label: inFolder ? 'Library folder' : 'Keep library in a folder',
              keywords: 'folder dropbox icloud google drive storage disk save sync files',
              icon: <FolderIcon />,
              run: () => setSheet({ mode: 'folder' }),
            },
          ]
        : []),
      ...(project && project.items.length
        ? [
            {
              id: 'copy-project',
              group: 'Actions',
              label: `Copy ${project.name || 'project'} for AI`,
              keywords: 'copy project ai markdown bundle prompt claude cursor',
              icon: <SparkleIcon />,
              run: () => copyProject(project),
            },
            {
              id: 'download-project',
              group: 'Actions',
              label: `Download ${project.name || 'project'} for AI`,
              keywords: 'download zip folder project ai readme claude code cursor',
              icon: <CodeIcon />,
              run: () => downloadForAi({ project }),
            },
          ]
        : []),
      {
        id: 'fill-missing',
        group: 'Actions',
        label: 'Fill in missing details',
        keywords: 'auto fill type tech dependencies license rules',
        icon: <SparkleIcon />,
        run: () => fillMissing(),
      },
      {
        id: 'ai-settings',
        group: 'Actions',
        label: 'AI fill settings',
        keywords: 'api key anthropic claude openai openrouter ollama model',
        icon: <SparkleIcon />,
        run: () => setSheet({ mode: 'ai' }),
      },
      {
        id: 'rail',
        group: 'Actions',
        label: rail ? 'Expand sidebar' : 'Collapse sidebar',
        keywords: 'sidebar rail collapse expand',
        hint: isMac ? '⌘ \\' : 'Ctrl \\',
        icon: <PanelIcon />,
        run: () => setRail(!rail),
      },
      ...(['dark', 'light', 'system'] as Theme[])
        .filter((t) => t !== theme)
        .map((t) => ({
          id: `theme-${t}`,
          group: 'Actions',
          label: `Use ${t === 'system' ? 'system' : t} theme`,
          keywords: 'theme appearance mode',
          icon: <ContrastIcon />,
          run: () => setTheme(t),
        })),
    ]
    for (const p of projects) {
      list.push({
        id: `project-${p.id}`,
        group: 'Projects',
        label: p.name || 'Untitled project',
        hint: `${projectCounts.get(p.id) ?? 0}`,
        icon: <FolderIcon />,
        run: () => {
          setFilters(NO_FILTERS)
          setQuery('')
          openProject(p.id)
        },
      })
    }
    for (const f of facets.types) {
      list.push({
        id: `type-${f.id}`,
        group: 'Filter by type',
        label: f.label,
        hint: `${f.count}`,
        keywords: 'type filter',
        icon: <SlidersIcon />,
        run: () => setFilters({ ...NO_FILTERS, types: [f.id] }),
      })
    }
    for (const e of entries ?? []) {
      list.push({
        id: `entry-${e.id}`,
        group: 'Components',
        label: e.name || domainOf(e.sourceUrl),
        hint: e.type ? typeLabel(e.type) : domainOf(e.sourceUrl),
        keywords: [domainOf(e.sourceUrl), ...e.tags, ...e.tech, typeLabel(e.type), ...e.files.map((f) => f.name), ...e.dependencies].join(' '),
        icon: <ImageIcon />,
        run: () => openDetail(e.id),
      })
    }
    return list
  }, [entries, projects, projectCounts, facets.types, theme, signedIn, sync, openAdd, goHome, doExport, openProject, openDetail, rail, setRail, fillMissing, project, copyProject, downloadForAi, inFolder])

  const menuProps = {
    count: entries?.length ?? 0,
    theme,
    onTheme: setTheme,
    onExport: () => doExport(),
    onImport: doImport,
    sync: syncStatus,
    onSyncNow: () => sync.syncNow(),
    onSignIn: () => setSheet({ mode: 'signin' }),
    onSignOut: async () => {
      await sync.signOut()
      toast('Signed out of sync. Entries on this device stay here.')
    },
    onAiSettings: () => setSheet({ mode: 'ai' }),
    onFillMissing: () => fillMissing(),
    folder: folderStatus,
    onFolder: () => setSheet({ mode: 'folder' }),
  }

  const filterChips = [
    ...filters.types.map((id) => ({ g: 'types' as const, id, label: typeLabel(id) })),
    ...filters.tech.map((id) => ({ g: 'tech' as const, id, label: id })),
    ...filters.tags.map((id) => ({ g: 'tags' as const, id, label: `#${id}` })),
  ]

  return (
    <div className={`app${rail ? ' is-rail' : ''}`}>
      <Sidebar
        total={entries?.length ?? 0}
        projects={projects}
        projectCounts={projectCounts}
        activeProject={activeProject}
        onProject={openProject}
        onNewProject={() => setSheet({ mode: 'project' })}
        facets={facets}
        filters={filters}
        onToggle={toggleFilter}
        onClear={(g) => setFilters(g ? { ...filters, [g]: [] } : NO_FILTERS)}
        onHome={goHome}
        rail={rail}
        onRail={setRail}
        searchRef={sideSearchRef}
        sync={syncStatus}
        onSync={onSyncButton}
        folder={folderStatus}
        onFolder={onFolderButton}
        settings={<Menu {...menuProps} placement="up" label="Settings" nav />}
      />

      <div className="content">
        <header className="topbar">
          <div className="topbar-inner">
            <div className="topbar-brand">
              <Brand onClick={goHome} />
            </div>
            <div className="search">
              <SearchIcon />
              <input
                ref={searchRef}
                type="search"
                className="input"
                placeholder={project ? `Search ${project.name || 'this project'}` : 'Search components'}
                aria-label="Search the library"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setQuery('')
                    e.currentTarget.blur()
                  }
                }}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
              />
              {searchFocused && !query && entries && entries.length > 0 && (
                <SearchTips
                  facets={facets}
                  onPick={(q) => {
                    setQuery(q.endsWith(':') || q === '-' ? q : `${q} `)
                    searchRef.current?.focus()
                  }}
                />
              )}
              {query ? (
                <button type="button" className="search-clear" aria-label="Clear search" onClick={() => setQuery('')}>
                  <XIcon size={14} />
                </button>
              ) : (
                <kbd className="search-kbd" aria-hidden="true">
                  /
                </kbd>
              )}
            </div>
            <div className="topbar-actions">
              <button type="button" className="btn btn-invisible palette-btn" onClick={() => setPalette(true)}>
                <span>Commands</span>
                <kbd>{isMac ? '⌘K' : 'Ctrl K'}</kbd>
              </button>
              <div className="phone-only topbar-phone">
                <SyncButton status={syncStatus} onClick={onSyncButton} />
                <Menu {...menuProps} />
              </div>
              {extVersion && inbox.length > 0 && (
                <button type="button" className="btn inbox-btn" onClick={() => setSheet({ mode: 'inbox' })}>
                  <InboxIcon />
                  <span>Inbox</span>
                  <span className="count count-accent">{inbox.length}</span>
                </button>
              )}
              <button type="button" className="btn btn-accent add-btn" onClick={() => openAdd()}>
                <PlusIcon />
                <span>Add component</span>
              </button>
            </div>
          </div>
        </header>

        <main className="main">
          {nudge && !signedIn && !inFolder && (
            <BackupNudge
              count={entryCount}
              backup={lastBackup()}
              canSync={syncStatus.state === 'signed-out'}
              canFolder={folderSupported()}
              onFolder={() => {
                setNudge(false)
                setSheet({ mode: 'folder' })
              }}
              onExport={() => doExport()}
              onSync={() => {
                setNudge(false)
                setSheet({ mode: 'signin' })
              }}
              onDismiss={() => setNudge(false)}
            />
          )}
          {project && (
            <ProjectHeader
              project={project}
              count={scopeCount}
              onBack={() => openProject(null)}
              onEdit={() => setSheet({ mode: 'project', id: project.id })}
              onExport={() => doExport(project.id)}
              onCopy={() => copyProject(project)}
              onDownload={() => downloadForAi({ project })}
            />
          )}

          {entries && entries.length > 0 && (
            <div className="toolbar">
              <div className="toolbar-title">
                {!project && <h1>All components</h1>}
                {(!project || filtering) && (
                  <span className="result-count">
                    {filtering ? `${visible.length} of ${scopeCount}` : scopeCount}
                  </span>
                )}
              </div>
              {filterChips.length > 0 && (
                <div className="active-filters" aria-label="Active filters">
                  {filterChips.map((c) => (
                    <button
                      key={`${c.g}:${c.id}`}
                      type="button"
                      className="chip chip-sm is-active"
                      onClick={() => toggleFilter(c.g, c.id)}
                      aria-label={`Remove filter ${c.label}`}
                    >
                      {c.label}
                      <XIcon size={12} />
                    </button>
                  ))}
                  <button type="button" className="link-btn" onClick={() => setFilters(NO_FILTERS)}>
                    Clear
                  </button>
                </div>
              )}
              <div className="toolbar-end">
                <button type="button" className="btn btn-sm phone-only" onClick={() => setSheet({ mode: 'filters' })}>
                  <SlidersIcon /> Filters
                  {activeFilters > 0 && <span className="count count-accent">{activeFilters}</span>}
                </button>
                <label className="size-control desktop-only" title="Card size">
                  <GridIcon />
                  <input
                    type="range"
                    min={SIZE_MIN}
                    max={SIZE_MAX}
                    step={20}
                    value={cardSize}
                    onChange={(e) => setCardSize(Number(e.target.value))}
                    aria-label="Card size"
                  />
                </label>
              </div>
            </div>
          )}

          {entries === null ? null : entries.length === 0 ? (
            <div className="empty empty-hero">
              <div className="empty-art" aria-hidden="true">
                <ImageIcon size={22} />
              </div>
              <h2>Start your library</h2>
              <p>
                Save a screenshot and the link where you found it. Code, prompts, type and a clip can come
                later.
              </p>
              <button type="button" className="btn btn-accent" onClick={() => openAdd()}>
                <PlusIcon /> Add component
              </button>
              <p className="empty-hint">
                <span className="hint-desktop">Paste or drop a screenshot anywhere on this page. </span>
                Moving from another device? Use Import in Settings.
              </p>
            </div>
          ) : project && scopeCount === 0 ? (
            <div className="empty">
              <h2>No components in this project yet</h2>
              <p>Open any component and add it from Details, or add a new one while this project is open.</p>
              <button type="button" className="btn btn-accent" onClick={() => openAdd()}>
                <PlusIcon /> Add component
              </button>
            </div>
          ) : visible.length === 0 ? (
            <div className="empty">
              <h2>Nothing matches</h2>
              <p>
                No components match {searching ? `"${query.trim()}"` : 'these filters'}
                {searching && activeFilters ? ' with these filters' : ''}.
              </p>
              <button type="button" className="btn" onClick={clearFilters}>
                Clear search and filters
              </button>
            </div>
          ) : (
            <Masonry
              items={visible}
              keyOf={(e) => e.id}
              ratioOf={ratioOf}
              columnWidth={cardSize}
              gap={GRID_GAP}
              extra={CAPTION_H}
              extraOf={hitHeight}
              render={(e) => <Card entry={e} onOpen={openDetail} isNew={e.id === freshId} hit={results.get(e.id)?.hit} />}
            />
          )}
        </main>
      </div>

      <TabBar
        active={tab}
        onLibrary={() => {
          setSheet(null)
          goHome()
        }}
        onProjects={() => setSheet({ mode: 'projects' })}
        onSearch={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' })
          searchRef.current?.focus()
        }}
        onAdd={() => openAdd()}
      />

      <input
        ref={importRef}
        type="file"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) doImport(f)
          e.target.value = ''
        }}
      />

      {palette && <CommandPalette commands={commands} onClose={() => setPalette(false)} />}

      {sheet?.mode === 'projects' && (
        <Sheet title="Projects" onClose={() => setSheet(null)}>
          <ul className="nav-list">
            <li>
              <button
                type="button"
                className={`nav-item${!activeProject ? ' is-on' : ''}`}
                onClick={() => {
                  openProject(null)
                  setSheet(null)
                }}
              >
                <GridIcon />
                <span className="nav-label">All components</span>
                <span className="nav-count">{entries?.length ?? 0}</span>
              </button>
            </li>
          </ul>
          <ProjectList
            projects={projects}
            counts={projectCounts}
            active={activeProject}
            onSelect={(id) => {
              openProject(id)
              setSheet(null)
            }}
          />
          <button type="button" className="btn btn-block btn-dashed sheet-new" onClick={() => setSheet({ mode: 'project' })}>
            <PlusIcon /> New project
          </button>
        </Sheet>
      )}

      {sheet?.mode === 'filters' && (
        <Sheet
          title="Filters"
          onClose={() => setSheet(null)}
          footer={
            <>
              <button type="button" className="btn btn-invisible" disabled={!activeFilters} onClick={() => setFilters(NO_FILTERS)}>
                Clear all
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setSheet(null)}>
                Show {visible.length} {visible.length === 1 ? 'component' : 'components'}
              </button>
            </>
          }
        >
          <div className="filter-sheet">
            <FilterGroups facets={facets} filters={filters} onToggle={toggleFilter} />
            {!facets.types.length && !facets.tech.length && !facets.tags.length && (
              <p className="nav-hint">Type, tech and tags you add show up here as filters.</p>
            )}
          </div>
        </Sheet>
      )}

      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div>
            <ImageIcon size={20} />
            Drop the screenshot to add it
          </div>
        </div>
      )}

      {detailEntry && (
        <Detail
          key={`detail:${detailEntry.id}`}
          entry={detailEntry}
          hit={results.get(detailEntry.id)?.hit}
          closeSignal={closeSignal}
          requestClose={requestClose}
          onClosed={onDetailClosed}
          onEdit={() => setSheet({ mode: 'edit', id: detailEntry.id })}
          onTag={(t) => {
            pendingTag.current = t
            requestClose()
          }}
          onCopyError={copyError}
          onDownload={() => downloadForAi({ entry: detailEntry })}
          projectNote={project?.items.find((i) => i.entryId === detailEntry.id)?.note || undefined}
          projects={projects}
          onAddToProject={(pid) => {
            const p = projects.find((x) => x.id === pid)
            addToProject(pid, detailEntry.id).then(() => p && toast(`Added to ${p.name}`))
          }}
          onRemoveFromProject={(pid) =>
            editProject(pid, (p) => ({ ...p, items: p.items.filter((i) => i.entryId !== detailEntry.id) }))
          }
          onProjectNote={(pid, note) =>
            editProject(pid, (p) => ({
              ...p,
              items: p.items.map((i) => (i.entryId === detailEntry.id ? { ...i, note } : i)),
            }))
          }
          onNewProject={() => setSheet({ mode: 'project', addEntryId: detailEntry.id })}
          onOpenProject={(pid) => {
            pendingProject.current = pid
            requestClose()
          }}
        />
      )}

      {sheet?.mode === 'signin' && (
        <SignIn
          onClose={() => setSheet(null)}
          onSignIn={async (p) => {
            await sync.signIn(p)
            toast('Signed in. Your library is syncing.')
          }}
        />
      )}

      {sheet && (sheet.mode === 'add' || editEntry) && (
        <EntryForm
          key={sheet.mode === 'edit' ? `edit:${sheet.id}` : sheet.mode === 'add' ? `add:${sheet.captureId ?? ''}` : 'add'}
          entry={editEntry}
          draft={sheet.mode === 'add' ? sheet.draft : undefined}
          merge={sheet.mode === 'edit' ? sheet.merge : undefined}
          entries={entries ?? []}
          onAddToExisting={(id, merge) =>
            setSheet({
              mode: 'edit',
              id,
              merge,
              captureId: sheet.mode === 'add' ? sheet.captureId : undefined,
              projectId: sheet.mode === 'add' ? sheet.projectId : undefined,
            })
          }
          allTags={allTags}
          allTech={allTech}
          onSave={async (e) => {
            await saveEntry(e, sheet.mode === 'add' || sheet.mode === 'edit' ? sheet.projectId : undefined)
            settleCapture(sheet.mode === 'add' || sheet.mode === 'edit' ? sheet.captureId : undefined)
          }}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.mode === 'folder' && (
        <FolderSheet
          status={folderStatus}
          onChoose={chooseFolder}
          onAllow={allowFolder}
          onSyncNow={() => folder.syncNow()}
          onStop={async () => {
            await folder.stop()
            toast('Stopped saving to the folder. Your library is still here.')
          }}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.mode === 'ai' && <AiSettingsSheet onClose={() => setSheet(null)} onSaved={(t) => toast(t)} />}

      {sheet?.mode === 'inbox' && (
        <InboxSheet
          items={inbox}
          onReview={reviewCapture}
          onDiscard={async (id) => {
            await ext.removeCapture(id)
            refreshInbox()
          }}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.mode === 'project' && (!sheet.id || editProjectTarget) && (
        <ProjectForm
          key={sheet.id ?? 'new-project'}
          project={editProjectTarget}
          onSave={saveProject}
          onDelete={editProjectTarget ? () => deleteProject(editProjectTarget.id) : undefined}
          onClose={() => setSheet(null)}
        />
      )}

      <Toasts items={toasts} onDismiss={dismissToast} />
    </div>
  )
}
