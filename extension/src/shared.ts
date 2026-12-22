/** Types and messages shared by every part of the extension. */

export interface CodeFile {
  name: string
  lang: string
  content: string
}

/** An element's HTML and the CSS that makes it look the way it does. */
export interface Reference {
  html: string
  css: string
}

export interface ProjectRef {
  id: string
  name: string
}

/** What the save panel asks for. */
export interface Details {
  name: string
  /** Missing when nobody was asked. The app works one out then. */
  category?: string
  notes: string
  files: CodeFile[]
  reference: Reference | null
  project: ProjectRef | null
}

/** Clicked, dragged around, or recorded. */
export type CaptureKind = 'element' | 'area' | 'clip'

interface Origin {
  kind: CaptureKind
  url: string
  title: string
}

/** A save on its way to the background. The picture is a data URL, since messages can't carry Blobs. */
export interface CaptureInput extends Details, Origin {
  image: string
}

/** A save waiting for the app to take it. */
export interface StoredCapture extends Details, Origin {
  id: string
  createdAt: number
  image: Blob | null
  clip: Blob | null
  /** A clip whose save panel is still open. The app doesn't hear about it yet. */
  draft?: boolean
}

/** What the app hears about a save before it takes it. It only needs the id now; versions before 0.3 list the rest. */
export interface CaptureSummary extends Origin {
  id: string
  createdAt: number
  name: string
  files: number
  hasClip: boolean
  project: ProjectRef | null
}

/** A part of the page in CSS pixels, relative to the viewport. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Size {
  w: number
  h: number
}

export interface PageMeta {
  url: string
  title: string
  name: string
}

export const MAX_CLIP_SECONDS = 20
export const DEFAULT_APP = 'https://modexo.dev'

/** Where the Modexo app lives, without a trailing slash. */
export async function getAppUrl(): Promise<string> {
  const { appUrl } = await chrome.storage.local.get('appUrl')
  return typeof appUrl === 'string' && appUrl ? appUrl.replace(/\/+$/, '') : DEFAULT_APP
}

const LINK = 'bridge-custom'

/** The site the app is on. Match patterns can't hold a port; the host covers every port. */
export function siteOf(appUrl: string) {
  const { protocol, hostname } = new URL(appUrl)
  return `${protocol}//${hostname}/*`
}

/** Whether the manifest already runs the bridge on a site. */
export const isBuiltIn = (site: string) =>
  (chrome.runtime.getManifest().content_scripts ?? []).some((c) => c.matches?.includes(site))

/** Runs the bridge where the app lives. An address of one's own needs access to that site first. */
export async function linkApp(appUrl: string) {
  const site = siteOf(appUrl)
  await chrome.scripting.unregisterContentScripts({ ids: [LINK] }).catch(() => {})
  if (isBuiltIn(site)) return
  await chrome.scripting.registerContentScripts([
    { id: LINK, matches: [site], js: ['bridge.js'], runAt: 'document_start', persistAcrossSessions: true },
  ])
}

/** What a save can go in. The Modexo app shares its lists each time it is open with the extension installed. */
export interface Places {
  /** Most used first. */
  categories: string[]
  projects: ProjectRef[]
  /** The id of the project the last save went in, or ''. */
  lastProject: string
}

export async function getPlaces(): Promise<Places> {
  const s = await chrome.storage.local.get(['categories', 'projects', 'target'])
  const projects = projectList(s.projects)
  return {
    categories: categoryList(s.categories),
    projects,
    lastProject: projects.some((p) => p.id === s.target) ? String(s.target) : '',
  }
}

export const categoryList = (v: unknown) =>
  (Array.isArray(v) ? v : []).filter((c): c is string => typeof c === 'string' && !!c.trim()).slice(0, 500)

export const projectList = (v: unknown): ProjectRef[] =>
  (Array.isArray(v) ? v : [])
    .filter((p) => p && typeof p.id === 'string' && p.id && typeof p.name === 'string')
    .slice(0, 500)
    .map((p) => ({ id: p.id.slice(0, 80), name: p.name.slice(0, 120) || 'Untitled project' }))

/** Messages sent to the background service worker. */
export type ToBackground =
  /** A picture of the visible tab, cropped to rect. */
  | { type: 'shot'; rect: Rect; viewport: Size }
  /** Answered with whether Modexo is open to take it. */
  | { type: 'save'; capture: CaptureInput }
  | { type: 'clip-start'; rect: Rect; viewport: Size; ratio: number; meta: PageMeta }
  | { type: 'clip-stop'; cancel?: boolean }
  /** Names a recorded clip and hands it to the app. Answered like a save. */
  | { type: 'clip-save'; id: string; details: Details }
  | { type: 'open-app' }
  /** From the bridge on the app's pages. */
  | { type: 'share'; categories: unknown; projects: unknown }
  | { type: 'inbox-list' }
  | { type: 'inbox-get'; id: string }
  | { type: 'inbox-remove'; id: string }
  /** From the offscreen recorder. */
  | { type: 'clip-done'; tabId: number; id: string; seconds: number }
  | { type: 'clip-failed'; tabId: number; error: string }

/** Messages sent to a tab: to the capture script, or to the bridge on the app's pages. */
export type ToTab =
  /** The toolbar button was pressed. */
  | { type: 'start' }
  /** Answered with true when the page is there to name the clip. */
  | { type: 'clip-saved'; id: string; image: string; seconds: number }
  | { type: 'clip-failed'; error: string }
  /** Answered with true by an open Modexo tab. */
  | { type: 'ping' }

/** Messages sent to the offscreen recorder. */
export type ToOffscreen =
  /** `ratio` is the screen's pixels per CSS pixel. */
  | { target: 'offscreen'; type: 'record'; streamId: string; tabId: number; rect: Rect; viewport: Size; ratio: number; meta: PageMeta }
  | { target: 'offscreen'; type: 'stop'; cancel?: boolean }

export interface Reply<T = unknown> {
  ok: boolean
  data?: T
  error?: string
}

export async function send<T = unknown>(msg: ToBackground): Promise<T> {
  // An update replaces the extension under pages that are already open.
  if (!chrome.runtime?.id) throw new Error('Modexo was updated. Reload this page and try again.')
  const r: Reply<T> | undefined = await chrome.runtime.sendMessage(msg)
  if (!r) throw new Error('Modexo did not answer. Reload this page and try again.')
  if (!r.ok) throw new Error(r.error || 'Something went wrong.')
  return r.data as T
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
