import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Entry, Project } from './types'
import * as db from './db'
import { downloadBlob, exportLibrary, merge, readLibrary } from './archive'
import { domainOf, normalizeUrl } from './media'
import { Card } from './components/Card'
import { Detail } from './components/Detail'
import { EntryForm } from './components/EntryForm'
import { FilterBar } from './components/FilterBar'
import { ProjectBar } from './components/ProjectBar'
import { ProjectForm } from './components/ProjectForm'
import { typeLabel } from './taxonomy'
import { Menu, type Theme } from './components/Menu'
import { Toasts, type ToastMsg } from './components/Toast'
import { SyncButton } from './components/SyncButton'
import { SignIn } from './components/SignIn'
import { createSync, type SyncStatus } from './sync'
import { ImageIcon, PlusIcon, SearchIcon, XIcon } from './components/Icons'

type SheetState =
  | { mode: 'add'; image?: Blob; url?: string }
  | { mode: 'edit'; id: string }
  | { mode: 'signin' }
  /** New project when id is missing. addEntryId puts that entry in the new project. */
  | { mode: 'project'; id?: string; addEntryId?: string }
  | null

const THEME_KEY = 'modexo:theme'
const THEME_COLORS = { light: '#ffffff', dark: '#0d1117' }

function readTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY)
    if (t === 'light' || t === 'dark') return t
  } catch {
    /* storage blocked */
  }
  return 'system'
}

function applyTheme(t: Theme) {
  const root = document.documentElement
  if (t === 'system') delete root.dataset.theme
  else root.dataset.theme = t
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const scheme = m.media.includes('dark') ? 'dark' : 'light'
    m.content = THEME_COLORS[t === 'system' ? scheme : t]
  })
  try {
    if (t === 'system') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, t)
  } catch {
    /* storage blocked */
  }
}

function matches(e: Entry, tokens: string[]) {
  if (!tokens.length) return true
  const hay = [e.name, ...e.tags, domainOf(e.sourceUrl), typeLabel(e.type), ...e.tech, ...e.dependencies]
    .join(' ')
    .toLowerCase()
  return tokens.every((t) => hay.includes(t))
}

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
  const [activeTags, setActiveTags] = useState<string[]>([])
  const [sheet, setSheet] = useState<SheetState>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [closeSignal, setCloseSignal] = useState(0)
  const [toasts, setToasts] = useState<ToastMsg[]>([])
  const [theme, setTheme] = useState<Theme>(readTheme)
  const [freshId, setFreshId] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const pendingTag = useRef<string | null>(null)
  const pendingProject = useRef<string | null>(null)
  const state = useRef({ detailId, sheet, entries, projects })
  state.current = { detailId, sheet, entries, projects }

  // Sync reads the live list and writes through apply, which keeps IndexedDB and state in step.
  const [sync] = useState(() =>
    createSync({
      getEntries: () => state.current.entries ?? [],
      apply: async (upserts, removed) => {
        if (upserts.length) await db.putMany(upserts)
        if (removed.length) await db.removeMany(removed)
        const map = new Map((state.current.entries ?? []).map((e) => [e.id, e]))
        for (const id of removed) map.delete(id)
        for (const e of upserts) map.set(e.id, e)
        const next = Array.from(map.values()).sort(byNewest)
        state.current.entries = next
        setEntries(next)
      },
      getProjects: () => state.current.projects,
      applyProjects: async (upserts, removed) => {
        if (upserts.length) await db.putProjects(upserts)
        if (removed.length) await db.removeProjects(removed)
        const map = new Map(state.current.projects.map((p) => [p.id, p]))
        for (const id of removed) map.delete(id)
        for (const p of upserts) map.set(p.id, p)
        const next = Array.from(map.values()).sort(byName)
        state.current.projects = next
        setProjects(next)
      },
    }),
  )
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(sync.status)
  useEffect(() => sync.subscribe(setSyncStatus), [sync])

  const toast = useCallback((text: string, tone?: 'error') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-2), { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 5000 : 2600)
  }, [])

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
    const onVisible = () => document.visibilityState === 'visible' && sync.syncNow()
    const onOnline = () => sync.syncNow()
    const tick = window.setInterval(() => document.visibilityState === 'visible' && sync.syncNow(), 60_000)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('focus', onVisible)
    return () => {
      clearInterval(tick)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('focus', onVisible)
    }
  }, [loaded, sync])

  useEffect(() => {
    document.documentElement.classList.toggle('is-locked', !!(detailId || sheet))
  }, [detailId, sheet])

  // Tags with counts, most used first.
  const tagCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of entries ?? []) for (const t of e.tags) m.set(t, (m.get(t) ?? 0) + 1)
    return Array.from(m, ([tag, count]) => ({ tag, count })).sort(
      (a, b) => b.count - a.count || a.tag.localeCompare(b.tag),
    )
  }, [entries])
  const allTags = useMemo(() => tagCounts.map((t) => t.tag), [tagCounts])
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

  useEffect(() => {
    // Drop filters for tags that no longer exist.
    setActiveTags((a) => (a.every((t) => allTags.includes(t)) ? a : a.filter((t) => allTags.includes(t))))
  }, [allTags])

  const tokens = useMemo(
    () =>
      query
        .toLowerCase()
        .split(/\s+/)
        .map((t) => t.replace(/^#/, ''))
        .filter(Boolean),
    [query],
  )
  const visible = useMemo(() => {
    const list = (entries ?? []).filter((e) => activeTags.every((t) => e.tags.includes(t)) && matches(e, tokens))
    if (!project) return list
    // Inside a project, show its components, most recently added first.
    const added = new Map(project.items.map((i) => [i.entryId, i.addedAt]))
    return list.filter((e) => added.has(e.id)).sort((a, b) => added.get(b.id)! - added.get(a.id)!)
  }, [entries, activeTags, tokens, project])
  const filtering = tokens.length > 0 || activeTags.length > 0
  const scopeCount = project ? (projectCounts.get(project.id) ?? 0) : (entries?.length ?? 0)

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
      sync.request()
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

  const openAdd = useCallback((init?: { image?: Blob; url?: string }) => {
    if (state.current.sheet) return
    setSheet({ mode: 'add', ...init })
  }, [])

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
        setActiveTags([pendingTag.current])
        setQuery('')
        pendingTag.current = null
        window.scrollTo({ top: 0 })
      }
      if (pendingProject.current) {
        setActiveProject(pendingProject.current)
        setActiveTags([])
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
            sync.request()
          })
          .catch(() => toast('Could not delete this entry.', 'error'))
      }
    },
    [toast, sync, writeProjects],
  )

  const saveEntry = useCallback(
    async (input: Entry) => {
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
      db.requestPersistence()
      const added = !(state.current.entries ?? []).some((e) => e.id === entry.id)
      setEntries((list) => {
        const cur = list ?? []
        return cur.some((e) => e.id === entry.id) ? cur.map((e) => (e.id === entry.id ? entry : e)) : [entry, ...cur]
      })
      // Adding while looking at a project puts the new component in that project too.
      const into = added && project ? project : undefined
      if (into) await addToProject(into.id, entry.id)
      if (added) {
        const shown = activeTags.every((t) => entry.tags.includes(t)) && matches(entry, tokens)
        if (!shown) {
          setActiveTags([])
          setQuery('')
        }
        setFreshId(entry.id)
        setTimeout(() => setFreshId((f) => (f === entry.id ? null : f)), 1400)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
      toast(into ? `Added to library and ${into.name}` : added ? 'Added to library' : 'Changes saved')
      sync.request()
    },
    [activeTags, tokens, toast, sync, project, addToProject],
  )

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
      db.requestPersistence()
      if (!s.addEntryId) {
        setActiveProject(created.id)
        setActiveTags([])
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
      sync.request()
    },
    [activeProject, toast, sync],
  )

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
      const coarse = matchMedia('(pointer: coarse)').matches
      if (coarse && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: only ? `Modexo project: ${only.name}` : 'Modexo library' })
          return
        } catch (err) {
          if ((err as Error).name === 'AbortError') return
        }
      }
      downloadBlob(file, name)
      toast(`Exported ${list.length} ${list.length === 1 ? 'entry' : 'entries'}`)
    },
    [entries, projects, toast],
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
        db.requestPersistence()
        if (result.toWrite.length) sync.request()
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

  const onSyncButton = useCallback(() => {
    const s = sync.status.state
    if (s === 'signed-out') setSheet({ mode: 'signin' })
    else if (s === 'unconfigured') toast('Sync is not set up on the server yet. Add a passcode in Vercel first.', 'error')
    else sync.syncNow()
  }, [sync, toast])

  // Paste an image or a link anywhere to start a new entry.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (state.current.sheet || state.current.detailId || isTyping(e.target)) return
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
      if (state.current.sheet || state.current.detailId || isTyping(e.target)) return
      if (e.key === '/' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        searchRef.current?.focus()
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

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="./" onClick={(e) => {
            e.preventDefault()
            setQuery('')
            setActiveTags([])
            setActiveProject(null)
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}>
            <span className="brand-mark" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            Modexo
          </a>
          <div className="search">
            <SearchIcon />
            <input
              ref={searchRef}
              type="search"
              className="input"
              placeholder="Search name, tag or site"
              aria-label="Search the library"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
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
          <div className="sync-slot">
            <SyncButton status={syncStatus} onClick={onSyncButton} />
          </div>
          <Menu
            count={entries?.length ?? 0}
            theme={theme}
            onTheme={setTheme}
            onExport={() => doExport()}
            onImport={doImport}
            sync={syncStatus}
            onSyncNow={() => sync.syncNow()}
            onSignIn={() => setSheet({ mode: 'signin' })}
            onSignOut={async () => {
              await sync.signOut()
              toast('Signed out of sync. Entries on this device stay here.')
            }}
          />
          <button type="button" className="btn btn-accent add-btn" onClick={() => openAdd()}>
            <PlusIcon />
            <span>Add</span>
          </button>
        </div>
      </header>

      <main className="main">
        {entries && entries.length > 0 && (
          <ProjectBar
            projects={projects}
            counts={projectCounts}
            active={activeProject}
            onSelect={(id) => {
              setActiveProject(id)
              window.scrollTo({ top: 0 })
            }}
            onNew={() => setSheet({ mode: 'project' })}
            onEdit={(id) => setSheet({ mode: 'project', id })}
            onExport={(id) => doExport(id)}
          />
        )}
        <FilterBar
          tags={tagCounts}
          active={activeTags}
          onToggle={(t) => setActiveTags((a) => (a.includes(t) ? a.filter((x) => x !== t) : [...a, t]))}
          onClear={() => setActiveTags([])}
        />

        {entries && entries.length > 0 && filtering && (
          <p className="result-line">
            {visible.length} of {scopeCount}
            {visible.length === 0 ? '' : ' shown'}
          </p>
        )}

        {entries === null ? null : entries.length === 0 ? (
          <div className="empty">
            <div className="empty-art" aria-hidden="true">
              <ImageIcon size={20} />
            </div>
            <h2>Start your library</h2>
            <p>Add a screenshot and the link where you found it. Name, tags, code, prompts and a clip can come later.</p>
            <button type="button" className="btn btn-accent" onClick={() => openAdd()}>
              <PlusIcon /> Add component
            </button>
            <p className="empty-hint">
              <span className="hint-desktop">You can also paste or drop a screenshot anywhere on this page. </span>
              Moving from another device? Use Import in the menu.
            </p>
          </div>
        ) : project && scopeCount === 0 ? (
          <div className="empty">
            <h2>No components in this project yet</h2>
            <p>Open any component and use Add to project, or add a new one while this project is open.</p>
            <button type="button" className="btn btn-accent" onClick={() => openAdd()}>
              <PlusIcon /> Add component
            </button>
          </div>
        ) : visible.length === 0 ? (
          <div className="empty">
            <h2>Nothing matches</h2>
            <p>No entries match {tokens.length ? `"${query.trim()}"` : 'these tags'}{tokens.length && activeTags.length ? ' with these tags' : ''}.</p>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setQuery('')
                setActiveTags([])
              }}
            >
              Clear search and filters
            </button>
          </div>
        ) : (
          <div className="grid">
            {visible.map((e) => (
              <Card key={e.id} entry={e} onOpen={openDetail} isNew={e.id === freshId} />
            ))}
          </div>
        )}
      </main>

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
          closeSignal={closeSignal}
          requestClose={requestClose}
          onClosed={onDetailClosed}
          onEdit={() => setSheet({ mode: 'edit', id: detailEntry.id })}
          onTag={(t) => {
            pendingTag.current = t
            requestClose()
          }}
          onCopyError={copyError}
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
          key={sheet.mode === 'edit' ? `edit:${sheet.id}` : 'add'}
          entry={editEntry}
          initialImage={sheet.mode === 'add' ? sheet.image : undefined}
          initialUrl={sheet.mode === 'add' ? sheet.url : undefined}
          allTags={allTags}
          allTech={allTech}
          onSave={saveEntry}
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

      <Toasts items={toasts} />
    </div>
  )
}
