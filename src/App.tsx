import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Entry } from './types'
import * as db from './db'
import { downloadBlob, exportLibrary, merge, readLibrary } from './archive'
import { domainOf, normalizeUrl } from './media'
import { Card } from './components/Card'
import { Detail } from './components/Detail'
import { EntryForm } from './components/EntryForm'
import { FilterBar } from './components/FilterBar'
import { Menu, type Theme } from './components/Menu'
import { Toasts, type ToastMsg } from './components/Toast'
import { SyncButton } from './components/SyncButton'
import { SignIn } from './components/SignIn'
import { createSync, type SyncStatus } from './sync'
import { ImageIcon, PlusIcon, SearchIcon, XIcon } from './components/Icons'

type SheetState = { mode: 'add'; image?: Blob; url?: string } | { mode: 'edit'; id: string } | { mode: 'signin' } | null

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
  const hay = `${e.name} ${e.tags.join(' ')} ${domainOf(e.sourceUrl)}`.toLowerCase()
  return tokens.every((t) => hay.includes(t))
}

const byNewest = (a: Entry, b: Entry) => b.createdAt - a.createdAt

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

export default function App() {
  const [entries, setEntries] = useState<Entry[] | null>(null)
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
  const state = useRef({ detailId, sheet, entries })
  state.current = { detailId, sheet, entries }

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
    db.getAll()
      .then(setEntries)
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
  const visible = useMemo(
    () => (entries ?? []).filter((e) => activeTags.every((t) => e.tags.includes(t)) && matches(e, tokens)),
    [entries, activeTags, tokens],
  )
  const filtering = tokens.length > 0 || activeTags.length > 0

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
      if (deleted && id) {
        db.removeMany([id])
          .then(() => db.putTombstones([{ id, updatedAt: Date.now(), synced: false }]))
          .then(() => {
            setEntries((list) => (list ?? []).filter((e) => e.id !== id))
            toast('Entry deleted')
            sync.request()
          })
          .catch(() => toast('Could not delete this entry.', 'error'))
      }
    },
    [toast, sync],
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
      toast(added ? 'Added to library' : 'Changes saved')
      sync.request()
    },
    [activeTags, tokens, toast, sync],
  )

  const doExport = useCallback(async () => {
    if (!entries?.length) return
    const blob = exportLibrary(entries)
    const date = new Date().toISOString().slice(0, 10)
    const name = `modexo-${date}.modexo`
    const file = new File([blob], name, { type: 'application/octet-stream' })
    const coarse = matchMedia('(pointer: coarse)').matches
    if (coarse && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Modexo library' })
        return
      } catch (err) {
        if ((err as Error).name === 'AbortError') return
      }
    }
    downloadBlob(file, name)
    toast(`Exported ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`)
  }, [entries, toast])

  const doImport = useCallback(
    async (file: File) => {
      try {
        const incoming = await readLibrary(file)
        const result = merge(entries ?? [], incoming)
        if (result.toWrite.length) await db.putMany(result.toWrite)
        setEntries(await db.getAll())
        db.requestPersistence()
        if (result.toWrite.length) sync.request()
        const parts = [
          result.added && `${result.added} new`,
          result.updated && `${result.updated} updated`,
          result.skipped && `${result.skipped} already up to date`,
        ].filter(Boolean)
        toast(parts.length ? `Imported: ${parts.join(', ')}` : 'That library file is empty.')
      } catch (err) {
        toast((err as Error).message || 'Import failed.', 'error')
      }
    },
    [entries, toast, sync],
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
  const copyError = useCallback(() => toast('Copy failed. Select the text and copy it by hand.', 'error'), [toast])

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="./" onClick={(e) => {
            e.preventDefault()
            setQuery('')
            setActiveTags([])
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
            onExport={doExport}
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
        <FilterBar
          tags={tagCounts}
          active={activeTags}
          onToggle={(t) => setActiveTags((a) => (a.includes(t) ? a.filter((x) => x !== t) : [...a, t]))}
          onClear={() => setActiveTags([])}
        />

        {entries && entries.length > 0 && filtering && (
          <p className="result-line">
            {visible.length} of {entries.length}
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
          onSave={saveEntry}
          onClose={() => setSheet(null)}
        />
      )}

      <Toasts items={toasts} />
    </div>
  )
}
