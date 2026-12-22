import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Entry, Project } from './types'
import { newId } from './db'
import { folderOn, folderSupported } from './folder'
import type { Draft } from './intake'
import { titleOf } from './media'
import { SIZE_MAX, SIZE_MIN, SIZE_STEP, applyTheme, forgetOldKeys, readRail, readSize, readTheme, saveRail, saveSize } from './prefs'
import { lastBackup, recordNudge, requestPersistence, shouldNudge } from './protection'
import { isSearching, parseQuery, score } from './search'
import { useExtension } from './useExtension'
import { componentCount, useFiles } from './useFiles'
import { useIntake } from './useIntake'
import { useLibrary } from './useLibrary'
import { ALL, viewKey, type View } from './view'
import { BackupNudge } from './components/BackupNudge'
import { Card } from './components/Card'
import { CategoryStrip } from './components/CategoryStrip'
import { Detail } from './components/Detail'
import type { MenuItem } from './components/Dropdown'
import { EntryForm } from './components/EntryForm'
import { FolderSheet } from './components/FolderSheet'
import { Grid } from './components/Grid'
import { Menu } from './components/Menu'
import { CategoryPicker } from './components/Picker'
import { Places } from './components/Places'
import { ProjectForm } from './components/ProjectForm'
import { Sheet } from './components/Sheet'
import { Brand, Sidebar } from './components/Sidebar'
import { SignIn } from './components/SignIn'
import { SyncButton } from './components/SyncButton'
import { TabBar } from './components/TabBar'
import { Toasts, useToasts } from './components/Toast'
import { ViewHead } from './components/ViewHead'
import { DownloadIcon, GridIcon, ImageIcon, PencilIcon, PlusIcon, SearchIcon, SparkleIcon, TrashIcon, UploadIcon, XIcon } from './components/Icons'

type SheetState =
  /** projectId: the project it goes in once saved. */
  | { mode: 'add'; draft?: Draft; projectId?: string }
  | { mode: 'edit'; id: string }
  /** A new project when id is missing. */
  | { mode: 'project'; id?: string }
  /** Phone only: every category and project. */
  | { mode: 'categories' }
  | { mode: 'signin' }
  | { mode: 'folder' }
  | null

const isDesktop = () => matchMedia('(min-width: 1024px)').matches
const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

/** A name short enough to read in a passing message. */
const short = (s: string) => (s.length > 40 ? `${s.slice(0, 38).trimEnd()}…` : s)
const projectName = (p: Project) => p.name || 'Untitled project'

function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  )
}

export default function App() {
  const { items: toasts, say, dismiss } = useToasts()
  const lib = useLibrary(() =>
    say('This browser window has no storage, so nothing you add will be kept.', { tone: 'error' }),
  )
  const { entries, projects, categories, syncStatus, folderStatus } = lib

  const [view, setView] = useState<View>(ALL)
  const [query, setQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const [sheet, setSheet] = useState<SheetState>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [closeSignal, setCloseSignal] = useState(0)
  /** The card whose category is being picked, and the button it was picked from. */
  const [filing, setFiling] = useState<{ id: string; anchor: HTMLElement } | null>(null)
  const [carrying, setCarrying] = useState(false)
  const [freshId, setFreshId] = useState<string | null>(null)
  const [nudge, setNudge] = useState(false)
  const [theme, setTheme] = useState(readTheme)
  const [cardSize, setCardSize] = useState(readSize)
  const [rail, setRail] = useState(readRail)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => applyTheme(theme), [theme])
  useEffect(() => saveSize(cardSize), [cardSize])
  useEffect(() => saveRail(rail), [rail])
  useEffect(forgetOldKeys, [])

  const state = useRef({ lib, sheet, detailId, filing })
  state.current = { lib, sheet, detailId, filing }
  /** Nothing is open over the grid. */
  const clear = useCallback(() => {
    const { sheet, detailId, filing } = state.current
    return !sheet && !detailId && !filing
  }, [])
  const entryOf = (id: string) => state.current.lib.entries?.find((e) => e.id === id)

  const covered = !!(detailId || sheet)
  useEffect(() => {
    document.documentElement.classList.toggle('is-locked', covered)
  }, [covered])

  useEffect(() => {
    if (!freshId) return
    const t = setTimeout(() => setFreshId(null), 1400)
    return () => clearTimeout(t)
  }, [freshId])

  // ---------------------------------------------------------------- what is showing

  // A category or project can go away while it is open, here or on another device. Everything shows then.
  const open: View =
    (view.kind === 'category' && !categories.some((c) => c.name === view.name)) ||
    (view.kind === 'project' && !projects.some((p) => p.id === view.id))
      ? ALL
      : view
  const openKey = viewKey(open)
  const project = open.kind === 'project' ? projects.find((p) => p.id === open.id) : undefined

  const show = useCallback((v: View) => {
    setView(v)
    setQuery('')
    window.scrollTo({ top: 0 })
  }, [])
  const goHome = () => show(ALL)

  const inView = useMemo(() => {
    const list = entries ?? []
    if (project) {
      // Most recently added first.
      const added = new Map(project.items.map((i) => [i.entryId, i.addedAt]))
      return list.filter((e) => added.has(e.id)).sort((a, b) => added.get(b.id)! - added.get(a.id)!)
    }
    if (open.kind === 'category') return list.filter((e) => e.category === open.name)
    if (open.kind === 'none') return list.filter((e) => !e.category)
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, project, openKey])

  // Search looks through everything, whatever is open. Clearing it goes back to where it started.
  const typed = useDeferredValue(query)
  const results = useMemo(() => {
    const q = parseQuery(typed)
    if (!isSearching(q)) return null
    return (entries ?? [])
      .map((entry) => ({ entry, fit: score(entry, q) }))
      .filter((r) => r.fit > 0)
      .sort((a, b) => b.fit - a.fit)
      .map((r) => r.entry)
  }, [entries, typed])
  const visible = results ?? inView

  const loose = useMemo(() => (entries ?? []).filter((e) => !e.category).length, [entries])
  const projectCounts = useMemo(() => {
    const ids = new Set((entries ?? []).map((e) => e.id))
    return new Map(projects.map((p) => [p.id, p.items.filter((i) => ids.has(i.entryId)).length]))
  }, [entries, projects])
  const allTags = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of entries ?? []) for (const t of e.tags) m.set(t, (m.get(t) ?? 0) + 1)
    return [...m.keys()].sort((a, b) => m.get(b)! - m.get(a)! || a.localeCompare(b))
  }, [entries])

  // ---------------------------------------------------------------- the open component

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

  /** Where to go once the component has closed. */
  const next = useRef<(() => void) | null>(null)
  const closeThen = (go: () => void) => {
    next.current = go
    requestClose()
  }

  const onDetailClosed = (deleted: boolean) => {
    const entry = detailId ? entryOf(detailId) : undefined
    setDetailId(null)
    if (history.state?.modexo === 'detail') history.back()
    next.current?.()
    next.current = null
    if (deleted && entry) void deleteEntry(entry)
  }

  // ---------------------------------------------------------------- changes

  const fail = (what: string) => (err: Error) => say(`${what} ${err?.message ?? ''}`.trim(), { tone: 'error' })

  const deleteEntry = (e: Entry) =>
    lib
      .deleteEntry(e.id)
      .then((undo) => undo && say(`Deleted ${short(titleOf(e))}`, { action: { label: 'Undo', run: undo } }))
      .catch(fail('Could not delete this component.'))

  const fileUnder = (id: string, category: string) => {
    const e = entryOf(id)
    if (!e) return
    const name = short(titleOf(e))
    const text = !category ? `Took ${name} out of ${e.category}` : e.category ? `Moved ${name} to ${category}` : `Added ${name} to ${category}`
    lib
      .fileUnder([id], category)
      .then((undo) => undo && say(text, { key: 'filed', action: { label: 'Undo', run: undo } }))
      .catch(fail('Could not change the category.'))
  }

  const newCategory = (raw: string, openIt: boolean) => {
    const name = lib.addCategory(raw)
    if (name && openIt) show({ kind: 'category', name })
  }

  const renameCategory = (from: string, raw: string) =>
    lib
      .renameCategory(from, raw)
      .then((r) => {
        if (!r) return
        setView({ kind: 'category', name: r.name })
        if (r.joined) say(`Moved everything in ${from} to ${r.name}`, { action: { label: 'Undo', run: r.undo } })
      })
      .catch(fail('Could not rename the category.'))

  const deleteCategory = (name: string) => {
    const n = categories.find((c) => c.name === name)?.count ?? 0
    lib
      .deleteCategory(name)
      .then((undo) =>
        say(`Deleted ${name}.${n ? ` Its ${componentCount(n)} ${n === 1 ? 'is' : 'are'} still in your library.` : ''}`, {
          action: { label: 'Undo', run: undo },
        }),
      )
      .catch(fail('Could not delete the category.'))
  }

  const outOfProject = (projectId: string, entryId: string) =>
    lib.editProject(projectId, (p) => ({ ...p, items: p.items.filter((i) => i.entryId !== entryId) }))

  const addToProject = (projectId: string, entryId: string) => {
    const p = projects.find((x) => x.id === projectId)
    const e = entryOf(entryId)
    if (!p || !e) return
    if (p.items.some((i) => i.entryId === entryId)) return say(`${short(titleOf(e))} is already in ${projectName(p)}`)
    lib
      .addToProject(projectId, entryId)
      .then(() =>
        say(`Added ${short(titleOf(e))} to ${projectName(p)}`, {
          key: 'filed',
          action: { label: 'Undo', run: () => outOfProject(projectId, entryId) },
        }),
      )
      .catch(fail('Could not add it to the project.'))
  }

  const createProject = async (fields: Pick<Project, 'name' | 'link' | 'notes'>, entryIds: string[] = []) => {
    const at = Date.now()
    const items = entryIds.map((entryId) => ({ entryId, note: '', addedAt: at }))
    const created: Project = { id: newId(), createdAt: at, updatedAt: at, ...fields, items }
    await lib.saveProjects([created])
    requestPersistence()
    return created
  }

  const deleteProject = (p: Project) =>
    lib
      .deleteProject(p.id)
      .then(
        (undo) =>
          undo &&
          say(`Deleted ${projectName(p)}. Its components are still in your library.`, { action: { label: 'Undo', run: undo } }),
      )
      .catch(fail('Could not delete the project.'))

  const openAdd = (draft?: Draft) =>
    setSheet({
      mode: 'add',
      draft: open.kind === 'category' && !results ? { category: open.name, ...draft } : draft,
      projectId: results ? undefined : project?.id,
    })

  /** Saves what the form made. The new component shows up highlighted, or the message offers to go to it. */
  const saveEntry = async (e: Entry) => {
    const isNew = !entryOf(e.id)
    await lib.saveEntries([e])
    if (!isNew) return say('Saved')
    const projectId = sheet?.mode === 'add' ? sheet.projectId : undefined
    if (projectId) await lib.addToProject(projectId, e.id)
    setQuery('')
    setFreshId(e.id)
    const hidden = open.kind === 'none' ? !!e.category : open.kind === 'category' && open.name !== e.category
    const there: View = e.category ? { kind: 'category', name: e.category } : ALL
    say(e.category ? `Added to ${e.category}` : 'Added to your library', {
      action: hidden ? { label: 'Show', run: () => show(there) } : undefined,
    })
  }

  // ---------------------------------------------------------------- ways in and out

  const files = useFiles(lib, say, () => setNudge(false))
  const dragging = useIntake(clear, openAdd)

  const arrived = useRef({ count: 0, at: 0 })
  useExtension(
    lib,
    (e, inProject) => {
      const a = arrived.current
      a.count = Date.now() - a.at < 5000 ? a.count + 1 : 1
      a.at = Date.now()
      setFreshId(e.id)
      const place = inProject ? projectName(inProject) : e.category || 'your library'
      if (a.count > 1) say(`Added ${componentCount(a.count)} from the extension`, { key: 'arrived' })
      else say(`Added ${short(titleOf(e))} to ${place}`, { key: 'arrived' })
    },
    (message) => say(message, { tone: 'error' }),
  )

  const chooseFolder = async () => {
    try {
      const name = await lib.folder.choose()
      if (name) say(`Saving your library to ${name}`)
    } catch (err) {
      fail('Could not use that folder.')(err as Error)
    }
  }
  const allowFolder = async () => {
    const allowed = await lib.folder.allow().catch(() => false)
    if (!allowed) say('Modexo needs access to the folder to keep saving to it.', { tone: 'error' })
  }
  const onFolderButton = () => {
    if (folderStatus.state === 'needs-permission') void allowFolder()
    else setSheet({ mode: 'folder' })
  }
  const onSyncButton = () => {
    if (syncStatus.state === 'signed-out') setSheet({ mode: 'signin' })
    else if (syncStatus.state === 'unconfigured')
      say('Sync is not set up on the server yet. Add a passcode in Vercel first.', { tone: 'error' })
    else lib.sync.syncNow()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.shiftKey || !clear()) return
      const mod = e.metaKey || e.ctrlKey
      if ((mod && e.key.toLowerCase() === 'k') || (!mod && e.key === '/' && !isTyping(e.target))) {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      } else if (mod && e.key === '\\' && isDesktop()) {
        e.preventDefault()
        setRail((r) => !r)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [clear])

  const signedIn = ['synced', 'syncing', 'offline', 'error'].includes(syncStatus.state)
  const inFolder = folderOn(folderStatus)
  const total = entries?.length ?? 0
  // Past 25 components with no sync, folder or recent backup, suggest one: once, then at most monthly.
  const settled = syncStatus.state !== 'checking' && folderStatus.state !== 'checking'
  useEffect(() => {
    if (!settled || nudge || !shouldNudge(total, signedIn || inFolder)) return
    recordNudge()
    setNudge(true)
  }, [total, signedIn, inFolder, settled, nudge])

  // ---------------------------------------------------------------- render

  const copyError = () => say('Copy failed. Select the text and copy it by hand.', { tone: 'error' })
  const onCategory = useCallback((id: string, anchor: HTMLElement) => setFiling({ id, anchor }), [])
  const onDrag = useCallback((id: string | null) => setCarrying(!!id), [])

  const places = {
    total,
    loose,
    categories,
    projects,
    projectCounts,
    view: results ? null : open,
    onView: show,
    onNewCategory: newCategory,
    onNewProject: () => setSheet({ mode: 'project' }),
  }
  const menuProps = {
    count: total,
    theme,
    onTheme: setTheme,
    onExport: () => files.exportFile(),
    onImport: files.importFile,
    sync: syncStatus,
    onSyncNow: () => lib.sync.syncNow(),
    onSignIn: () => setSheet({ mode: 'signin' }),
    onSignOut: async () => {
      await lib.sync.signOut()
      say('Signed out of sync. The components on this device stay here.')
    },
    folder: folderStatus,
    onFolder: () => setSheet({ mode: 'folder' }),
  }

  const addButton = (
    <button type="button" className="btn btn-accent" onClick={() => openAdd()}>
      <PlusIcon /> Add component
    </button>
  )

  const head = results
    ? { title: `Results for “${typed.trim()}”` }
    : project
      ? {
          title: projectName(project),
          menuLabel: 'Project actions',
          menu: [
            { label: 'Edit project', icon: <PencilIcon />, run: () => setSheet({ mode: 'project', id: project.id }) },
            {
              label: 'Download for AI',
              icon: <DownloadIcon />,
              disabled: !inView.length,
              run: () => files.downloadForAi({ project }),
            },
            { label: 'Export project', icon: <UploadIcon />, disabled: !inView.length, run: () => files.exportFile(project) },
            { label: 'Delete project', icon: <TrashIcon />, danger: true, run: () => deleteProject(project) },
          ] satisfies MenuItem[],
          link: project.link,
          notes: project.notes,
        }
      : open.kind === 'category'
        ? {
            title: open.name,
            onRename: (name: string) => renameCategory(open.name, name),
            menuLabel: 'Category actions',
            menu: [
              { label: 'Delete category', icon: <TrashIcon />, danger: true, run: () => deleteCategory(open.name) },
            ] satisfies MenuItem[],
          }
        : { title: open.kind === 'none' ? 'Uncategorized' : 'All components' }

  const empty = results ? (
    <Empty
      title="Nothing matches"
      action={
        <button type="button" className="btn" onClick={() => setQuery('')}>
          Clear search
        </button>
      }
    >
      No component has “{typed.trim()}” in its name, category, tags, notes or code.
    </Empty>
  ) : open.kind === 'category' ? (
    <Empty title={`Nothing in ${open.name} yet`} action={addButton}>
      Everything you file under {open.name} shows up here.
    </Empty>
  ) : open.kind === 'project' ? (
    <Empty title="Nothing in this project yet" action={addButton}>
      Add a component here, or open one you have and choose Add to project.
    </Empty>
  ) : open.kind === 'none' ? (
    <Empty
      title="Everything has a category"
      action={
        <button type="button" className="btn" onClick={goHome}>
          Show all components
        </button>
      }
    >
      Components without one show up here.
    </Empty>
  ) : (
    <div className="empty empty-hero">
      <div className="empty-art" aria-hidden="true">
        <ImageIcon size={22} />
      </div>
      <h2>Save your first component</h2>
      <p>A picture or a link is enough. Add the code and notes when you have them.</p>
      {addButton}
      <p className="empty-hint">
        <span className="hint-desktop">You can also paste or drop a picture anywhere on this page. </span>
        Moving from another device? Import your library in Settings.
      </p>
    </div>
  )

  const detail = detailId ? entries?.find((e) => e.id === detailId) : undefined
  const editing = sheet?.mode === 'edit' ? entries?.find((e) => e.id === sheet.id) : undefined
  const editingProject = sheet?.mode === 'project' && sheet.id ? projects.find((p) => p.id === sheet.id) : undefined
  const filingEntry = filing && entries?.find((e) => e.id === filing.id)

  return (
    <div className={`app${rail ? ' is-rail' : ''}${carrying ? ' is-carrying' : ''}`}>
      <Sidebar
        {...places}
        onCard={(id, to) => {
          if (to.kind === 'project') addToProject(to.id, id)
          else if (to.kind !== 'all') fileUnder(id, to.kind === 'category' ? to.name : '')
        }}
        onHome={goHome}
        rail={rail}
        carrying={carrying}
        onRail={setRail}
        sync={syncStatus}
        onSync={onSyncButton}
        folder={folderStatus}
        onFolder={onFolderButton}
        settings={<Menu {...menuProps} nav />}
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
                placeholder="Search components"
                aria-label="Search components"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  window.scrollTo({ top: 0 })
                }}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape') return
                  setQuery('')
                  e.currentTarget.blur()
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
            <div className="topbar-actions">
              <div className="phone-only topbar-phone">
                <SyncButton status={syncStatus} onClick={onSyncButton} />
                <Menu {...menuProps} />
              </div>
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
              count={total}
              backup={lastBackup()}
              canSync={syncStatus.state === 'signed-out'}
              canFolder={folderSupported()}
              onFolder={() => {
                setNudge(false)
                setSheet({ mode: 'folder' })
              }}
              onExport={() => files.exportFile()}
              onSync={() => {
                setNudge(false)
                setSheet({ mode: 'signin' })
              }}
              onDismiss={() => setNudge(false)}
            />
          )}

          {categories.length > 0 && (
            <CategoryStrip categories={categories} loose={loose} view={places.view} onView={show} />
          )}

          {entries && (total > 0 || open.kind !== 'all') && (
            <ViewHead key={results ? 'search' : openKey} {...head} count={visible.length}>
              {project && inView.length > 0 && !results && (
                <button type="button" className="btn btn-sm" onClick={() => files.copyProject(project)}>
                  <SparkleIcon /> Copy for AI
                </button>
              )}
              <label className="size-control desktop-only" title="Card size">
                <GridIcon />
                <input
                  type="range"
                  min={SIZE_MIN}
                  max={SIZE_MAX}
                  step={SIZE_STEP}
                  value={cardSize}
                  onChange={(e) => setCardSize(Number(e.target.value))}
                  style={{ '--at': (cardSize - SIZE_MIN) / (SIZE_MAX - SIZE_MIN) } as CSSProperties}
                  aria-label="Card size"
                />
              </label>
            </ViewHead>
          )}

          {entries &&
            (visible.length ? (
              <Grid
                items={visible}
                view={results ? 'search' : openKey}
                size={cardSize}
                render={(e) => (
                  <Card
                    key={e.id}
                    entry={e}
                    onOpen={openDetail}
                    onCategory={onCategory}
                    onDrag={onDrag}
                    isNew={e.id === freshId}
                  />
                )}
              />
            ) : (
              empty
            ))}
        </main>
      </div>

      <TabBar
        active={sheet?.mode === 'categories' ? 'categories' : searchFocused || results ? 'search' : 'library'}
        onLibrary={goHome}
        onCategories={() => setSheet({ mode: 'categories' })}
        onSearch={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' })
          searchRef.current?.focus()
        }}
        onAdd={() => openAdd()}
      />

      {filing && filingEntry && (
        <CategoryPicker
          anchor={filing.anchor}
          categories={categories}
          value={filingEntry.category}
          onPick={(c) => fileUnder(filing.id, c)}
          onClose={() => setFiling(null)}
        />
      )}

      {sheet?.mode === 'categories' && (
        <Sheet title="Categories" onClose={() => setSheet(null)}>
          <div className="places">
            <Places
              {...places}
              onView={(v) => {
                show(v)
                setSheet(null)
              }}
              onNewCategory={(name, openIt) => {
                newCategory(name, openIt)
                if (openIt) setSheet(null)
              }}
            />
          </div>
        </Sheet>
      )}

      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div>
            <ImageIcon size={20} />
            Drop it to add it
          </div>
        </div>
      )}

      {detail && (
        <Detail
          key={`detail-${detail.id}`}
          entry={detail}
          categories={categories}
          closeSignal={closeSignal}
          requestClose={requestClose}
          onClosed={onDetailClosed}
          onEdit={() => setSheet({ mode: 'edit', id: detail.id })}
          onCategory={(c) => lib.fileUnder([detail.id], c).catch(fail('Could not change the category.'))}
          onTag={(t) =>
            closeThen(() => {
              setQuery(`#${t}`)
              window.scrollTo({ top: 0 })
            })
          }
          onCopyError={copyError}
          onDownload={() => files.downloadForAi({ entry: detail })}
          projectNote={project?.items.find((i) => i.entryId === detail.id)?.note || undefined}
          projects={projects}
          onAddToProject={(id) => lib.addToProject(id, detail.id).catch(fail('Could not add it to the project.'))}
          onNewProject={(name) =>
            createProject({ name, link: '', notes: '' }, [detail.id]).catch(fail('Could not make the project.'))
          }
          onRemoveFromProject={(id) => outOfProject(id, detail.id)}
          onProjectNote={(id, note) =>
            lib.editProject(id, (p) => ({
              ...p,
              items: p.items.map((i) => (i.entryId === detail.id ? { ...i, note } : i)),
            }))
          }
          onOpenProject={(id) => closeThen(() => show({ kind: 'project', id }))}
        />
      )}

      {sheet && (sheet.mode === 'add' || editing) && (
        <EntryForm
          key={editing ? `edit-${editing.id}` : 'add'}
          entry={editing}
          draft={sheet.mode === 'add' ? sheet.draft : undefined}
          categories={categories}
          allTags={allTags}
          onSave={saveEntry}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.mode === 'project' && (!sheet.id || editingProject) && (
        <ProjectForm
          key={`project-${sheet.id ?? 'new'}`}
          project={editingProject}
          onSave={async (fields) => {
            if (editingProject) await lib.editProject(editingProject.id, (p) => ({ ...p, ...fields }))
            else show({ kind: 'project', id: (await createProject(fields)).id })
          }}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.mode === 'signin' && (
        <SignIn
          onClose={() => setSheet(null)}
          onSignIn={async (p) => {
            await lib.sync.signIn(p)
            say('Signed in. Your library is syncing.')
          }}
        />
      )}

      {sheet?.mode === 'folder' && (
        <FolderSheet
          status={folderStatus}
          onChoose={chooseFolder}
          onAllow={allowFolder}
          onSyncNow={() => lib.folder.syncNow()}
          onStop={async () => {
            await lib.folder.stop()
            say('Stopped saving to the folder. Your library is still here.')
          }}
          onClose={() => setSheet(null)}
        />
      )}

      <Toasts items={toasts} onDismiss={dismiss} />
    </div>
  )
}
