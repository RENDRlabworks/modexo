import { useCallback, useEffect, useRef, useState } from 'react'
import type { Entry, Project } from './types'
import * as ext from './extension'
import { readImage } from './media'
import type { Library } from './useLibrary'

/**
 * Brings in what was saved with the browser extension, as soon as Modexo sees it. A save that can't be added stays
 * in the extension and is tried again the next time the page loads.
 */
export function useExtension(
  lib: Library,
  onAdded: (entry: Entry, project?: Project) => void,
  onError: (message: string) => void,
) {
  const [on, setOn] = useState(false)
  const ready = lib.entries !== null
  const live = useRef({ lib, onAdded, onError })
  live.current = { lib, onAdded, onError }
  const tried = useRef(new Set<string>())
  const work = useRef({ busy: false, again: false })

  const add = async (id: string) => {
    const c = await ext.getCapture(id)
    const { lib, onAdded } = live.current
    const entries = lib.entries ?? []
    if (c.retakeOf) {
      const entry = entries.find((e) => e.id === c.retakeOf)
      if (entry && c.image) await lib.saveEntries([{ ...entry, ...(await readImage(c.image)), updatedAt: Date.now() }])
    } else if (!entries.some((e) => e.id === c.id)) {
      const entry = await ext.entryFromCapture(c, lib.known())
      await lib.saveEntries([entry])
      const project = lib.projects.find((p) => p.id === c.project?.id)
      if (project) await lib.addToProject(project.id, entry.id)
      onAdded(entry, project)
    }
    await ext.removeCapture(id)
  }

  const bringIn = useCallback(async () => {
    if (work.current.busy) {
      work.current.again = true
      return
    }
    work.current.busy = true
    try {
      do {
        work.current.again = false
        const waiting = await ext.listCaptures().catch(() => [])
        for (const { id } of waiting) {
          if (tried.current.has(id)) continue
          tried.current.add(id)
          await add(id).catch((err: Error) =>
            live.current.onError(`A save from the extension could not be added. ${err.message}`),
          )
        }
      } while (work.current.again)
    } finally {
      work.current.busy = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    let here = true
    ext.connect().then((version) => here && version && setOn(true))
    // Extensions before 0.3 open the app at an address that asks to review a save.
    if (/^#(review=|inbox$)/.test(location.hash)) {
      history.replaceState(history.state, '', location.pathname + location.search)
    }
    return () => {
      here = false
    }
  }, [])

  useEffect(() => {
    if (!on || !ready) return
    void bringIn()
    return ext.subscribe(() => void bringIn())
  }, [on, ready, bringIn])

  // The extension offers these when saving, so it hears about them whenever they change. Most used first.
  const offered = JSON.stringify([
    [...lib.categories].sort((a, b) => b.count - a.count).map((c) => c.name),
    lib.projects.map((p) => ({ id: p.id, name: p.name || 'Untitled project' })),
  ])
  useEffect(() => {
    if (!on || !ready) return
    const [categories, projects] = JSON.parse(offered)
    ext.share(categories, projects).catch(() => {})
  }, [on, ready, offered])
}
