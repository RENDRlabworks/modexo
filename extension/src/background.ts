import * as inbox from './inbox-db'
import {
  blobToDataUrl,
  dataUrlToBlob,
  getSettings,
  getTarget,
  makeThumb,
  newId,
  type CaptureInput,
  type Mode,
  type Rect,
  type Reply,
  type StoredCapture,
  type ToBackground,
  type ToOffscreen,
  type ToTab,
} from './shared'

/** The tab being recorded, if any. Kept in session storage so the popup can offer Stop. */
let recording: { tabId: number } | null = null
const setRecording = (r: { tabId: number } | null) => {
  recording = r
  chrome.storage.session.set({ recordingTab: r?.tabId ?? null }).catch(() => {})
  chrome.action.setBadgeText({ text: r ? 'REC' : '' }).catch(() => {})
  if (r) chrome.action.setBadgeBackgroundColor({ color: '#e5484d' }).catch(() => {})
  else updateBadge()
}

async function updateBadge() {
  if (recording) return
  const n = await inbox.count().catch(() => 0)
  await chrome.action.setBadgeBackgroundColor({ color: '#c8f53c' })
  await chrome.action.setBadgeTextColor?.({ color: '#0a0f00' })
  await chrome.action.setBadgeText({ text: n ? String(n) : '' })
}

async function inboxChanged() {
  await chrome.storage.local.set({ inboxRev: Date.now() })
  await updateBadge()
}

const RESTRICTED = "Chrome doesn't let extensions capture this page. Try it on a regular website."

async function start(tabId: number, mode: Mode) {
  if (recording && mode === 'clip') throw new Error('A clip is already recording.')
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['capture.js'] })
  } catch {
    throw new Error(RESTRICTED)
  }
  const msg: ToTab = { type: 'mode', mode }
  await chrome.tabs.sendMessage(tabId, msg)
}

async function shot(windowId: number, rect: Rect | undefined, viewport: { w: number; h: number }) {
  const full = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' })
  if (!rect) return full
  const blob = dataUrlToBlob(full)
  if (!blob) throw new Error('The screenshot could not be read.')
  const bmp = await createImageBitmap(blob)
  // The screenshot is in device pixels; the rect is in CSS pixels.
  const sx = bmp.width / viewport.w
  const sy = bmp.height / viewport.h
  const x = Math.max(0, Math.round(rect.x * sx))
  const y = Math.max(0, Math.round(rect.y * sy))
  const w = Math.min(bmp.width - x, Math.round(rect.w * sx))
  const h = Math.min(bmp.height - y, Math.round(rect.h * sy))
  if (w < 2 || h < 2) throw new Error('That area is too small to capture.')
  const c = new OffscreenCanvas(w, h)
  c.getContext('2d')!.drawImage(bmp, x, y, w, h, 0, 0, w, h)
  bmp.close()
  return blobToDataUrl(await c.convertToBlob({ type: 'image/png' }))
}

async function store(input: CaptureInput) {
  const image = input.image ? dataUrlToBlob(input.image) : null
  const clip = input.clip ? dataUrlToBlob(input.clip) : null
  const c: StoredCapture = {
    ...input,
    id: newId(),
    createdAt: Date.now(),
    image,
    clip,
    thumb: image ? await makeThumb(image) : '',
    project: await getTarget(),
  }
  await inbox.put(c)
  await inboxChanged()
  // One-click saves skip review: the app adds them on its own.
  if (!c.auto && (await getSettings()).reviewNow) await openApp(c.id)
  return { id: c.id, count: await inbox.count(), project: c.project?.name ?? '' }
}

/** Focuses an open Modexo tab, or opens one, and asks it to review a capture or show the inbox. */
async function openApp(review?: string, showInbox = false) {
  const { appUrl } = await getSettings()
  const base = appUrl.replace(/\/+$/, '')
  const hash = review ? `#review=${review}` : showInbox ? '#inbox' : ''
  let origin: string
  try {
    origin = new URL(base).origin
  } catch {
    throw new Error('The Modexo address in settings is not a valid web address.')
  }
  const [tab] = await chrome.tabs.query({ url: `${origin}/*` }).catch(() => [] as chrome.tabs.Tab[])
  if (!tab?.id) {
    await chrome.tabs.create({ url: `${base}/${hash}` })
    return
  }
  await chrome.tabs.update(tab.id, { active: true })
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {})
  if (!review && !showInbox) return
  const msg: ToTab = review ? { type: 'review', id: review } : { type: 'inbox' }
  try {
    await chrome.tabs.sendMessage(tab.id, msg)
  } catch {
    // The tab was open before the extension: reload it so the bridge loads, landing on the capture.
    await chrome.tabs.update(tab.id, { url: `${base}/${hash}` })
    await chrome.tabs.reload(tab.id)
  }
}

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] })
  if (contexts.length) return
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: 'Records the selected part of the tab as a short clip.',
  })
}

async function toOffscreen(msg: ToOffscreen) {
  // The recorder page may still be loading right after it is created.
  for (let i = 0; i < 20; i++) {
    try {
      const r: Reply | undefined = await chrome.runtime.sendMessage(msg)
      if (r && !r.ok) throw new Error(r.error)
      return
    } catch (err) {
      const text = String((err as Error).message)
      if (!/Receiving end does not exist|Could not establish connection/.test(text)) throw err
      await new Promise((r) => setTimeout(r, 100))
    }
  }
  throw new Error('The recorder did not start.')
}

/**
 * Runs in the page itself: catches what its Copy buttons write, instead of the clipboard getting
 * it. Covers the Clipboard API and the older execCommand('copy') with a copy event.
 */
function watchCopies() {
  type Hooked = Window & { __modexoCopy?: { copies: string[]; undo: () => void } }
  const w = window as Hooked
  if (w.__modexoCopy) return null
  const copies: string[] = []
  const clip = navigator.clipboard
  const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)
  const had = { writeText: clip && own(clip, 'writeText'), write: clip && own(clip, 'write') }
  const exec = document.execCommand
  const setData = DataTransfer.prototype.setData
  if (clip) {
    Object.defineProperty(clip, 'writeText', { configurable: true, writable: true, value: (t: string) => (copies.push(String(t)), Promise.resolve()) })
    Object.defineProperty(clip, 'write', {
      configurable: true,
      writable: true,
      value: async (items: ClipboardItem[]) => {
        for (const it of items) if (it.types.includes('text/plain')) copies.push(await (await it.getType('text/plain')).text())
      },
    })
  }
  DataTransfer.prototype.setData = function (format: string, data: string) {
    if (/^text(\/plain)?$/i.test(format)) copies.push(String(data))
    return setData.call(this, format, data)
  }
  // A copy that only selects text: take the selection, and keep it off the clipboard.
  document.execCommand = function (cmd: string, ...rest: unknown[]) {
    if (String(cmd).toLowerCase() !== 'copy') return (exec as (...a: unknown[]) => boolean).call(document, cmd, ...rest)
    const before = copies.length
    const stop = (e: ClipboardEvent) => {
      // The page's own copy listener has had its turn; nothing it set reaches the clipboard.
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    window.addEventListener('copy', stop)
    document.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() }))
    window.removeEventListener('copy', stop)
    if (copies.length === before) {
      const a = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null
      const picked = a && 'value' in a && typeof a.selectionStart === 'number' ? a.value.slice(a.selectionStart, a.selectionEnd ?? undefined) : ''
      copies.push(picked || String(window.getSelection() ?? ''))
    }
    return true
  }
  w.__modexoCopy = {
    copies,
    undo: () => {
      if (clip) {
        if (had.writeText === false) delete (clip as unknown as Record<string, unknown>).writeText
        if (had.write === false) delete (clip as unknown as Record<string, unknown>).write
      }
      DataTransfer.prototype.setData = setData
      document.execCommand = exec
    },
  }
  return null
}

/**
 * Runs in the page: code editors draw only the lines on screen, so each one's whole text is
 * written onto its element, where the capture script (which can't see the page's objects) reads it.
 */
function markEditors() {
  type View = { state?: { doc?: { toString(): string } } }
  // Where CodeMirror 6 keeps its view on the element: cmTile from 6.39, cmView before.
  type Node6 = Element & { cmTile?: { root?: { view?: View } }; cmView?: { view?: View; rootView?: { view?: View } } }
  for (const el of Array.from(document.querySelectorAll<Node6>('.cm-content'))) {
    try {
      const doc = (el.cmTile?.root?.view ?? el.cmView?.rootView?.view ?? el.cmView?.view)?.state?.doc
      if (doc) el.setAttribute('data-modexo-text', doc.toString())
    } catch {
      /* not a CodeMirror we know */
    }
  }
  for (const el of Array.from(document.querySelectorAll<Element & { CodeMirror?: { getValue(): string } }>('.CodeMirror'))) {
    try {
      const code = el.querySelector('.CodeMirror-code')
      if (code && el.CodeMirror) code.setAttribute('data-modexo-text', el.CodeMirror.getValue())
    } catch {
      /* not a CodeMirror we know */
    }
  }
  return null
}

/** Runs in the page: hands back what was caught and puts the clipboard calls back. */
function readCopies(): string[] {
  type Hooked = Window & { __modexoCopy?: { copies: string[]; undo: () => void } }
  const w = window as Hooked
  const hook = w.__modexoCopy
  if (!hook) return []
  hook.undo()
  delete w.__modexoCopy
  return hook.copies
}

async function handle(msg: ToBackground, sender: chrome.runtime.MessageSender): Promise<unknown> {
  switch (msg.type) {
    case 'start':
      return start(msg.tabId, msg.mode)
    case 'shot': {
      const windowId = sender.tab?.windowId
      if (windowId === undefined) throw new Error('No tab to capture.')
      return shot(windowId, msg.rect, msg.viewport)
    }
    case 'save':
      return store(msg.capture)
    case 'retake': {
      const waiting = await inbox.get(msg.id).catch(() => undefined)
      const image = dataUrlToBlob(msg.capture.image)
      if (!image) throw new Error('The screenshot could not be read.')
      if (waiting) {
        // Not added yet: change it where it waits.
        await inbox.put({ ...waiting, image, thumb: await makeThumb(image), reference: msg.capture.reference ?? waiting.reference })
        await inboxChanged()
        return { id: waiting.id }
      }
      // Already in the library: the app swaps the picture on the component it made.
      return store({ ...msg.capture, auto: true, retakeOf: msg.id })
    }
    case 'clip-start': {
      const tabId = sender.tab?.id
      if (tabId === undefined) throw new Error('No tab to record.')
      if (recording) throw new Error('A clip is already recording.')
      let streamId: string
      try {
        streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId })
      } catch {
        throw new Error('Start clip recording from the Modexo button in the toolbar, on the page you want to record.')
      }
      await ensureOffscreen()
      setRecording({ tabId })
      try {
        await toOffscreen({ target: 'offscreen', type: 'record', streamId, tabId, rect: msg.rect, viewport: msg.viewport, meta: msg.meta })
      } catch (err) {
        setRecording(null)
        throw err
      }
      return null
    }
    case 'clip-stop':
      if (recording) await toOffscreen({ target: 'offscreen', type: 'stop', cancel: msg.cancel })
      return null
    case 'clip-done': {
      setRecording(null)
      // The recorder stores the clip itself but can't read storage, so the project goes on here.
      const project = await getTarget()
      const c = await inbox.get(msg.id).catch(() => undefined)
      if (c && c.project === undefined) await inbox.put({ ...c, project })
      await inboxChanged()
      const m: ToTab = { type: 'clip-saved', id: msg.id, count: msg.count, project: project?.name ?? '' }
      chrome.tabs.sendMessage(msg.tabId, m).catch(() => {})
      if ((await getSettings()).reviewNow) await openApp(msg.id)
      return null
    }
    case 'clip-failed': {
      setRecording(null)
      const m: ToTab = { type: 'clip-failed', error: msg.error }
      chrome.tabs.sendMessage(msg.tabId, m).catch(() => {})
      return null
    }
    case 'fetch-video': {
      const res = await fetch(msg.url)
      if (!res.ok) throw new Error(`The site answered ${res.status}.`)
      const blob = await res.blob()
      if (!blob.type.startsWith('video/') && !blob.type.includes('octet-stream')) throw new Error('That link is not a video file.')
      if (blob.size > 60 * 1024 * 1024) throw new Error('That video is too large to save. Record a clip instead.')
      return blobToDataUrl(blob)
    }
    case 'fetch-json': {
      // Registries that don't allow pages on other sites to read them, when the site is allowed here.
      const res = await fetch(msg.url)
      if (!res.ok) throw new Error(`The site answered ${res.status}.`)
      return res.json()
    }
    case 'read-editors': {
      const tabId = sender.tab?.id
      if (tabId === undefined) throw new Error('No tab to read.')
      await chrome.scripting.executeScript({ target: { tabId, frameIds: [sender.frameId ?? 0] }, world: 'MAIN', func: markEditors })
      return null
    }
    case 'copy-watch':
    case 'copy-read': {
      const tabId = sender.tab?.id
      if (tabId === undefined) throw new Error('No tab to read.')
      const [r] = await chrome.scripting.executeScript({
        target: { tabId, frameIds: [sender.frameId ?? 0] },
        world: 'MAIN',
        func: msg.type === 'copy-watch' ? watchCopies : readCopies,
      })
      return r?.result ?? null
    }
    case 'open-app':
      return openApp(msg.review, msg.inbox)
    case 'inbox-list':
      return inbox.list()
    case 'inbox-get': {
      const c = await inbox.get(msg.id)
      if (!c) throw new Error('That capture is no longer in the inbox.')
      return {
        ...c,
        image: c.image ? await blobToDataUrl(c.image) : '',
        clip: c.clip ? await blobToDataUrl(c.clip) : '',
      }
    }
    case 'inbox-remove':
      await inbox.remove(msg.id)
      await inboxChanged()
      return null
    case 'inbox-count':
      return inbox.count()
    case 'projects': {
      const projects = (Array.isArray(msg.projects) ? msg.projects : [])
        .filter((p) => p && typeof p.id === 'string' && p.id && typeof p.name === 'string')
        .slice(0, 500)
        .map((p) => ({ id: p.id.slice(0, 80), name: p.name.slice(0, 120) || 'Untitled project' }))
      await chrome.storage.local.set({ projects })
      return null
    }
    case 'status':
      return { recording: recording?.tabId ?? null, count: await inbox.count() }
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Messages meant for the offscreen recorder pass through here too.
  if (!msg || msg.target === 'offscreen') return false
  handle(msg as ToBackground, sender).then(
    (data) => sendResponse({ ok: true, data } satisfies Reply),
    (err) => sendResponse({ ok: false, error: String((err as Error)?.message ?? err) } satisfies Reply),
  )
  return true
})

const COMMANDS: Record<string, Mode> = {
  'save-component': 'component',
  'capture-area': 'area',
  'capture-element': 'element',
  'capture-code': 'code',
}

chrome.commands.onCommand.addListener((command, tab) => {
  const mode = COMMANDS[command]
  if (mode && tab?.id !== undefined) start(tab.id, mode).catch(() => {})
})

chrome.runtime.onInstalled.addListener(() => {
  updateBadge()
})
chrome.runtime.onStartup.addListener(() => {
  updateBadge()
})

// A recorded tab that closes or navigates ends its recording.
chrome.tabs.onRemoved.addListener((tabId) => {
  if (recording?.tabId === tabId) toOffscreen({ target: 'offscreen', type: 'stop', cancel: true }).catch(() => setRecording(null))
})
