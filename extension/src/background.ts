import * as inbox from './inbox-db'
import {
  blobToDataUrl,
  categoryList,
  dataUrlToBlob,
  getAppUrl,
  linkApp,
  projectList,
  type CaptureInput,
  type ProjectRef,
  type Rect,
  type Reply,
  type Size,
  type ToBackground,
  type ToOffscreen,
  type ToTab,
} from './shared'

/** The tab being recorded. Kept in session storage too, since Chrome stops this worker when it is idle. */
let recording: { tabId: number } | null = null
const ready = chrome.storage.session.get('recordingTab').then(({ recordingTab }) => {
  if (typeof recordingTab === 'number') recording = { tabId: recordingTab }
})

function setRecording(r: { tabId: number } | null) {
  recording = r
  chrome.storage.session.set({ recordingTab: r?.tabId ?? null }).catch(() => {})
  void updateBadge()
}

/** REC while recording, else how many saves are waiting for the app to open. */
async function updateBadge() {
  const n = recording ? 0 : await inbox.count().catch(() => 0)
  await chrome.action.setBadgeBackgroundColor({ color: recording ? '#e5484d' : '#c8f53c' })
  await chrome.action.setBadgeTextColor?.({ color: recording ? '#ffffff' : '#0a0f00' })
  await chrome.action.setBadgeText({ text: recording ? 'REC' : n ? String(n) : '' })
  const title = recording ? 'Stop recording' : n ? `Save to Modexo (${n} waiting for you to open it)` : 'Save to Modexo'
  await chrome.action.setTitle({ title })
}

/** The bridge on the app's pages watches this counter, so an open Modexo adds the save right away. */
async function inboxChanged() {
  await chrome.storage.local.set({ inboxRev: Date.now() })
  await updateBadge()
}

/** The toolbar button and its shortcut: starts a save, or stops the recording that is running. */
async function press(tabId: number | undefined) {
  await ready
  if (recording) {
    await toOffscreen({ target: 'offscreen', type: 'stop' }).catch(() => setRecording(null))
    return
  }
  if (tabId === undefined) return
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['capture.js'] })
    await chrome.tabs.sendMessage(tabId, { type: 'start' } satisfies ToTab)
  } catch {
    // Chrome's own pages and the Web Store are closed to extensions. A note under the button says so. Chrome
    // takes it away again when the tab goes to another page.
    await chrome.action.setPopup({ tabId, popup: 'blocked.html' })
    await chrome.action.openPopup().catch(() => {})
  }
}

async function visibleTab(windowId: number) {
  try {
    return await chrome.tabs.captureVisibleTab(windowId, { format: 'png' })
  } catch (err) {
    // Chrome allows two of these a second. A quick retake waits its turn.
    if (!/PER_SECOND/.test((err as Error).message)) throw err
    await new Promise((r) => setTimeout(r, 1000))
    return chrome.tabs.captureVisibleTab(windowId, { format: 'png' })
  }
}

async function shot(windowId: number, rect: Rect, viewport: Size) {
  const blob = dataUrlToBlob(await visibleTab(windowId))
  if (!blob) throw new Error('The picture could not be read.')
  const bmp = await createImageBitmap(blob)
  // The picture is in device pixels; the rect is in CSS pixels.
  const sx = bmp.width / viewport.w
  const sy = bmp.height / viewport.h
  const x = Math.max(0, Math.round(rect.x * sx))
  const y = Math.max(0, Math.round(rect.y * sy))
  const w = Math.min(bmp.width - x, Math.round(rect.w * sx))
  const h = Math.min(bmp.height - y, Math.round(rect.h * sy))
  if (w < 2 || h < 2) throw new Error('That part is too small to save.')
  const c = new OffscreenCanvas(w, h)
  c.getContext('2d')!.drawImage(bmp, x, y, w, h, 0, 0, w, h)
  bmp.close()
  return blobToDataUrl(await c.convertToBlob({ type: 'image/png' }))
}

/** The next save starts with the same project picked. */
const remember = (project: ProjectRef | null) => chrome.storage.local.set({ target: project?.id ?? '' })

async function store(input: CaptureInput) {
  const image = dataUrlToBlob(input.image)
  if (!image) throw new Error('The picture could not be read.')
  await inbox.put({ ...input, id: crypto.randomUUID(), createdAt: Date.now(), image, clip: null })
  await remember(input.project)
  await inboxChanged()
  return (await appTab()) !== null
}

/** The tab Modexo is open in. Finding it by address would need access to every tab, so it is the one that last shared its lists. */
async function appTab(): Promise<number | null> {
  const { appTab: id } = await chrome.storage.session.get('appTab')
  if (typeof id !== 'number') return null
  const there = await chrome.tabs.sendMessage(id, { type: 'ping' } satisfies ToTab).catch(() => false)
  return there === true ? id : null
}

/** Goes to the open Modexo tab, or opens one. */
async function openApp() {
  const id = await appTab()
  if (id === null) {
    await chrome.tabs.create({ url: await getAppUrl() })
    return
  }
  const tab = await chrome.tabs.update(id, { active: true })
  if (tab) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {})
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

async function handle(msg: ToBackground, sender: chrome.runtime.MessageSender): Promise<unknown> {
  await ready
  switch (msg.type) {
    case 'shot': {
      const windowId = sender.tab?.windowId
      if (windowId === undefined) throw new Error('No tab to take a picture of.')
      return shot(windowId, msg.rect, msg.viewport)
    }
    case 'save':
      return store(msg.capture)
    case 'clip-start': {
      const tabId = sender.tab?.id
      if (tabId === undefined) throw new Error('No tab to record.')
      if (recording) throw new Error('A clip is already recording.')
      let streamId: string
      try {
        streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId })
      } catch {
        throw new Error('Click the Modexo button in the toolbar and try again. Chrome only allows recording from there.')
      }
      await ensureOffscreen()
      setRecording({ tabId })
      try {
        const { rect, viewport, ratio, meta } = msg
        await toOffscreen({ target: 'offscreen', type: 'record', streamId, tabId, rect, viewport, ratio, meta })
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
      const c = await inbox.get(msg.id)
      if (!c) return null
      const image = c.image ? await blobToDataUrl(c.image) : ''
      const named = await chrome.tabs
        .sendMessage(msg.tabId, { type: 'clip-saved', id: msg.id, image, seconds: msg.seconds } satisfies ToTab)
        .then((r) => r === true, () => false)
      if (!named) {
        // The page it was recorded on is gone, and with it the place to ask for a name. It is kept as it is.
        await inbox.put({ ...c, draft: false })
        await inboxChanged()
      }
      return null
    }
    case 'clip-failed':
      setRecording(null)
      chrome.tabs.sendMessage(msg.tabId, { type: 'clip-failed', error: msg.error } satisfies ToTab).catch(() => {})
      return null
    case 'clip-save': {
      const c = await inbox.get(msg.id)
      // Left open so long that the app was given it as it was.
      if (!c) throw new Error('This clip is already in Modexo. Name it there.')
      await inbox.put({ ...c, ...msg.details, draft: false })
      await remember(msg.details.project)
      await inboxChanged()
      return (await appTab()) !== null
    }
    case 'open-app':
      return openApp()
    case 'share':
      await chrome.storage.local.set({ categories: categoryList(msg.categories), projects: projectList(msg.projects) })
      if (sender.tab?.id !== undefined) await chrome.storage.session.set({ appTab: sender.tab.id })
      return null
    case 'inbox-list':
      return inbox.list()
    case 'inbox-get': {
      const c = await inbox.get(msg.id)
      if (!c) throw new Error('That save is no longer here.')
      return {
        // Versions of the app before this one read these too.
        installCommand: '',
        dependencies: [],
        ...c,
        image: c.image ? await blobToDataUrl(c.image) : '',
        clip: c.clip ? await blobToDataUrl(c.clip) : '',
      }
    }
    case 'inbox-remove':
      await inbox.remove(msg.id)
      await inboxChanged()
      return null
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

chrome.action.onClicked.addListener((tab) => void press(tab.id))

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'open', title: 'Open Modexo', contexts: ['action'] })
  })
  // Chrome drops the link to an address of one's own with every update.
  getAppUrl().then(linkApp).catch(() => {})
  void updateBadge()
})
chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === 'open') openApp().catch(() => {})
})
chrome.runtime.onStartup.addListener(() => void updateBadge())

// Closing the tab being recorded calls the recording off.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await ready
  if (recording?.tabId === tabId) toOffscreen({ target: 'offscreen', type: 'stop', cancel: true }).catch(() => setRecording(null))
})

declare const __TEST__: boolean
// Automation can't press the toolbar button, so test builds let a test do it.
if (__TEST__) Object.assign(self, { __modexoPress: press })
