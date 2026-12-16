import type { CodeFile, Reference } from './types'

/**
 * Talks to the Modexo browser extension. The extension keeps captures in a small inbox of its
 * own; a bridge script it runs on this page relays requests over window.postMessage. A capture
 * stays in the inbox until the app saves or discards it, so a closed tab or a crash loses nothing.
 */

export type CaptureKind = 'area' | 'element' | 'code' | 'clip' | 'video'

/** A project as the extension knows it: enough to offer it in the toolbar menu. */
export interface ProjectRef {
  id: string
  name: string
}

/** One inbox item, without its media, for listing. */
export interface CaptureSummary {
  id: string
  createdAt: number
  kind: CaptureKind
  url: string
  title: string
  name: string
  /** Small JPEG data URL. */
  thumb: string
  files: number
  hasClip: boolean
  /** The project picked in the extension when this was captured. Missing from older extensions. */
  project?: ProjectRef | null
  /** Saved with one click: added to the library on its own, with no review. */
  auto?: boolean
  /** A new thumbnail for the component added from the capture with this id. */
  retakeOf?: string
}

export interface Capture {
  id: string
  createdAt: number
  kind: CaptureKind
  url: string
  title: string
  name: string
  image: Blob | null
  clip: Blob | null
  files: CodeFile[]
  installCommand: string
  dependencies: string[]
  reference: Reference | null
  project?: ProjectRef | null
  auto?: boolean
  retakeOf?: string
}

const APP = 'modexo-app'
const EXT = 'modexo-extension'

type Listener = (e: { type: 'changed' } | { type: 'review'; id: string } | { type: 'inbox' }) => void

let seq = 0
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
const listeners = new Set<Listener>()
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
  } else if (d.type === 'hello') {
    onHello?.(String(d.version ?? ''))
  } else if (d.type === 'changed') {
    listeners.forEach((l) => l({ type: 'changed' }))
  } else if (d.type === 'review' && typeof d.id === 'string') {
    listeners.forEach((l) => l({ type: 'review', id: d.id }))
  } else if (d.type === 'inbox') {
    listeners.forEach((l) => l({ type: 'inbox' }))
  }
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

export function subscribe(l: Listener) {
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

export const listInbox = () => request<CaptureSummary[]>('list')
export const getCapture = (id: string) => request<Capture>('get', { captureId: id }, 120000)
export const removeCapture = (id: string) => request<void>('remove', { captureId: id })
/** Shares the project list so the extension can offer "Save to" a project. Older extensions ignore it. */
export const shareProjects = (projects: ProjectRef[]) => request<void>('projects', { projects }, 5000)

const KIND_LABEL: Record<CaptureKind, string> = {
  area: 'Screenshot',
  element: 'Element',
  code: 'Code',
  clip: 'Clip',
  video: 'Video',
}
export const kindLabel = (k: CaptureKind) => KIND_LABEL[k] ?? 'Capture'

/** Page titles often carry the site name: "Button | Acme UI" becomes "Button". */
export function cleanTitle(title: string) {
  const first = title.split(/\s+[|·•–—-]\s+/)[0]?.trim() ?? ''
  return first.length > 1 && first.length < 80 ? first : title.trim().slice(0, 80)
}
