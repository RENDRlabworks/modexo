/** Types and messages shared by every part of the extension. */

export interface CodeFile {
  name: string
  lang: string
  content: string
}

export interface Reference {
  html: string
  css: string
}

export type CaptureKind = 'area' | 'element' | 'code' | 'clip' | 'video'
export type Mode = 'component' | 'area' | 'element' | 'code' | 'clip' | 'video'

/** What a capture holds before it is stored. Media travel as data URLs, since messages can't carry Blobs. */
export interface CaptureInput {
  kind: CaptureKind
  url: string
  title: string
  name: string
  image: string
  clip: string
  files: CodeFile[]
  installCommand: string
  dependencies: string[]
  reference: Reference | null
  /** Saved with one click: the app adds it to the library on its own, with no review. */
  auto?: boolean
  /** A new thumbnail for a component already added from the capture with this id. */
  retakeOf?: string
}

/** A project in the Modexo app, as the app last shared it. */
export interface ProjectRef {
  id: string
  name: string
}

/** A capture as kept in the inbox. */
export interface StoredCapture extends Omit<CaptureInput, 'image' | 'clip'> {
  id: string
  createdAt: number
  image: Blob | null
  clip: Blob | null
  /** Small JPEG data URL for lists. */
  thumb: string
  /** The project picked in the toolbar menu when this was captured. Missing on older captures. */
  project?: ProjectRef | null
}

export interface CaptureSummary {
  id: string
  createdAt: number
  kind: CaptureKind
  url: string
  title: string
  name: string
  thumb: string
  files: number
  hasClip: boolean
  project: ProjectRef | null
  auto: boolean
  retakeOf: string
}

/** A region of the page in CSS pixels, relative to the viewport. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface PageMeta {
  url: string
  title: string
  name: string
}

export const MAX_CLIP_SECONDS = 20

export interface Settings {
  /** Where the Modexo app lives, without a trailing slash. */
  appUrl: string
  /** Open Modexo to review each capture as soon as it is saved. */
  reviewNow: boolean
}

export const DEFAULT_SETTINGS: Settings = { appUrl: 'https://modexo.dev', reviewNow: false }

/**
 * Projects come from the Modexo app each time it opens with the extension installed. The toolbar menu's
 * "Save to" choice is remembered until changed, so captures keep going to the last project picked.
 */
export async function getProjects(): Promise<{ projects: ProjectRef[]; target: string }> {
  const s = await chrome.storage.local.get(['projects', 'target'])
  const projects = Array.isArray(s.projects)
    ? s.projects.filter((p): p is ProjectRef => !!p && typeof p.id === 'string' && typeof p.name === 'string')
    : []
  return { projects, target: typeof s.target === 'string' ? s.target : '' }
}

/** The project new captures go to, or null for the library alone. */
export async function getTarget(): Promise<ProjectRef | null> {
  const { projects, target } = await getProjects()
  return projects.find((p) => p.id === target) ?? null
}

export async function getSettings(): Promise<Settings> {
  const s = await chrome.storage.local.get(['appUrl', 'reviewNow'])
  return {
    appUrl: typeof s.appUrl === 'string' && s.appUrl ? s.appUrl : DEFAULT_SETTINGS.appUrl,
    reviewNow: typeof s.reviewNow === 'boolean' ? s.reviewNow : DEFAULT_SETTINGS.reviewNow,
  }
}

/** Messages sent to the background service worker. */
export type ToBackground =
  | { type: 'start'; mode: Mode; tabId: number }
  /** Screenshot of the visible tab, cropped to rect (CSS pixels) when given. */
  | { type: 'shot'; rect?: Rect; viewport: { w: number; h: number } }
  | { type: 'save'; capture: CaptureInput }
  /** Swaps the thumbnail of a one-click capture, in the inbox or, once added, in the library. */
  | { type: 'retake'; id: string; capture: CaptureInput }
  | { type: 'clip-start'; rect: Rect; viewport: { w: number; h: number }; meta: PageMeta }
  | { type: 'clip-stop'; cancel?: boolean }
  | { type: 'fetch-video'; url: string }
  | { type: 'fetch-json'; url: string }
  /** Catches what the page's own Copy buttons copy, in the sender's tab, until copy-read. */
  | { type: 'copy-watch' }
  | { type: 'copy-read' }
  /** Has the page's code editors write their whole text onto their elements, for reading. */
  | { type: 'read-editors' }
  | { type: 'open-app'; review?: string; inbox?: boolean }
  | { type: 'inbox-list' }
  | { type: 'inbox-get'; id: string }
  | { type: 'inbox-remove'; id: string }
  | { type: 'inbox-count' }
  /** The app's projects, relayed by the bridge. */
  | { type: 'projects'; projects: ProjectRef[] }
  | { type: 'status' }
  /** From the offscreen recorder. */
  | { type: 'clip-done'; tabId: number; id: string; count: number }
  | { type: 'clip-failed'; tabId: number; error: string }

/** Messages sent to the capture script in a tab. */
export type ToTab =
  | { type: 'mode'; mode: Mode }
  | { type: 'clip-saved'; id: string; count: number; project?: string }
  | { type: 'clip-failed'; error: string }
  | { type: 'review'; id: string }
  | { type: 'inbox' }

/** Messages sent to the offscreen recorder. */
export type ToOffscreen =
  | { target: 'offscreen'; type: 'record'; streamId: string; tabId: number; rect: Rect; viewport: { w: number; h: number }; meta: PageMeta }
  | { target: 'offscreen'; type: 'stop'; cancel?: boolean }

export interface Reply<T = unknown> {
  ok: boolean
  data?: T
  error?: string
}

export function send<T = unknown>(msg: ToBackground): Promise<T> {
  return chrome.runtime.sendMessage(msg).then((r: Reply<T> | undefined) => {
    if (!r) throw new Error('Modexo did not answer. Reload the extension and try again.')
    if (!r.ok) throw new Error(r.error || 'Something went wrong.')
    return r.data as T
  })
}

/** Blob to data URL without FileReader, which service workers don't have. */
export async function blobToDataUrl(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer())
  let bin = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return `data:${b.type || 'application/octet-stream'};base64,${btoa(bin)}`
}

export function dataUrlToBlob(url: string): Blob | null {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url)
  if (!m) return null
  if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type: m[1] })
  const bin = atob(m[3])
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: m[1] })
}

export const newId = () => crypto.randomUUID()

/** A small JPEG preview for lists, made where createImageBitmap and OffscreenCanvas exist. */
export async function makeThumb(image: Blob, width = 240): Promise<string> {
  try {
    const bmp = await createImageBitmap(image)
    const scale = Math.min(1, width / bmp.width)
    const w = Math.max(1, Math.round(bmp.width * scale))
    const h = Math.max(1, Math.round(Math.min(bmp.height * scale, width * 1.5)))
    const c = new OffscreenCanvas(w, h)
    c.getContext('2d')!.drawImage(bmp, 0, 0, bmp.width * scale, bmp.height * scale)
    bmp.close()
    return blobToDataUrl(await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 }))
  } catch {
    return ''
  }
}
