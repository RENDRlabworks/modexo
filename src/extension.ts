import type { CodeFile, Entry } from './types'
import { cleanCategory } from './categories'
import { cleanTitle, guessCategory, guessName } from './guess'
import { normalizeUrl, posterFrom, readClip, readImage, type ClipInfo } from './media'
import { normalizeFiles } from './model'
import { makeTile } from './tile'

/**
 * Talks to the Modexo browser extension. Saves made on other pages wait in the extension; a bridge script it runs on
 * this page relays requests over window.postMessage. A save stays there until the app has stored it, so a closed
 * tab or a crash loses nothing.
 */

/** A project as the extension knows it: enough to offer it when saving. */
export interface ProjectRef {
  id: string
  name: string
}

/** Something saved on another page. Everything past `clip` depends on the extension's version. */
export interface Capture {
  id: string
  url: string
  title: string
  name: string
  image: Blob | null
  clip: Blob | null
  files?: CodeFile[]
  /** Chosen when it was saved. Missing from extensions before 0.3. */
  category?: string
  notes?: string
  project?: ProjectRef | null
  /** From extensions before 0.3: a new picture for the component saved from the capture with this id. */
  retakeOf?: string
}

const APP = 'modexo-app'
const EXT = 'modexo-extension'

let seq = 0
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
const listeners = new Set<() => void>()
let connected: Promise<string | null> | null = null
let onHello: ((version: string) => void) | null = null

function onMessage(ev: MessageEvent) {
  if (ev.source !== window || !ev.data || ev.data.source !== EXT) return
  const d = ev.data
  if (typeof d.reply === 'number') {
    const p = pending.get(d.reply)
    if (!p) return
    pending.delete(d.reply)
    if (d.ok) p.resolve(d.data)
    else p.reject(new Error(d.error || 'The extension could not do that.'))
  } else if (d.type === 'hello') onHello?.(String(d.version ?? ''))
  // Extensions before 0.3 also ask to review a save. The app adds everything by itself now, so it is the same news.
  else if (['changed', 'review', 'inbox'].includes(d.type)) listeners.forEach((l) => l())
}

/** Resolves to the extension's version, or null when it isn't installed or doesn't answer. */
export function connect(): Promise<string | null> {
  if (connected) return connected
  window.addEventListener('message', onMessage)
  connected = new Promise((resolve) => {
    // The bridge marks the page before the app loads, so a missing mark means no extension here.
    if (!document.documentElement.dataset.modexoExtension) return resolve(null)
    const t = setTimeout(() => resolve(null), 3000)
    onHello = (v) => {
      clearTimeout(t)
      resolve(v || 'unknown')
    }
    window.postMessage({ source: APP, type: 'hello' }, location.origin)
  })
  return connected
}

/** Calls back whenever something was saved on another page. */
export function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

function request<T>(type: string, payload: Record<string, unknown> = {}, timeout = 30000): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = ++seq
    const t = setTimeout(() => {
      pending.delete(id)
      reject(new Error('The extension did not answer. Reload this page and try again.'))
    }, timeout)
    pending.set(id, {
      resolve: (v) => {
        clearTimeout(t)
        resolve(v as T)
      },
      reject: (e) => {
        clearTimeout(t)
        reject(e)
      },
    })
    window.postMessage({ source: APP, id, type, ...payload }, location.origin)
  })
}

export const listCaptures = () => request<{ id: string }[]>('list')
export const getCapture = (id: string) => request<Capture>('get', { captureId: id }, 120000)
export const removeCapture = (id: string) => request<void>('remove', { captureId: id })
/** Shares the categories and projects, so the extension can offer them when saving. */
export const share = (categories: string[], projects: ProjectRef[]) =>
  request<void>('projects', { categories, projects }, 5000)

const NO_CLIP = { clip: null, clipW: 0, clipH: 0, clipDuration: 0 }

/** The component a save becomes. A missing name or category is worked out from the page's title and link. */
export async function entryFromCapture(c: Capture, known: string[]): Promise<Entry> {
  const sourceUrl = normalizeUrl(c.url)
  const files = normalizeFiles(c as unknown as Record<string, unknown>)
  const name = c.name.trim() || cleanTitle(c.title) || guessName({ sourceUrl, files })
  const clip: ClipInfo | typeof NO_CLIP = c.clip ? await readClip(c.clip).catch(() => NO_CLIP) : NO_CLIP
  // A save with no picture, or one that can't be read, still gets in: it is given one.
  const picture = await Promise.resolve(c.image ?? (clip.clip ? posterFrom(clip.clip) : makeTile({ name, sourceUrl, files })))
    .then(readImage)
    .catch(async () => readImage(await makeTile({ name, sourceUrl, files })))
  const now = Date.now()
  return {
    // The save's own id, so two Modexo tabs that both pick it up end up with one component.
    id: c.id,
    createdAt: now,
    updatedAt: now,
    name,
    category: c.category === undefined ? guessCategory({ name, sourceUrl, files }, known) : cleanCategory(c.category, known),
    sourceUrl,
    tags: [],
    notes: c.notes?.trim() ?? '',
    files,
    tech: [],
    license: 'unknown',
    ...picture,
    ...clip,
  }
}
