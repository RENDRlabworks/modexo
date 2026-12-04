import { dataUrlToBlob, type Reply, type ToBackground, type ToTab } from './shared'

/**
 * Runs on the Modexo app's pages and relays between the app and the extension. The app posts
 * requests on window; the bridge answers on window. Media arrive from the extension as data
 * URLs and leave here as Blobs, which window messages can carry.
 */

const APP = 'modexo-app'
const EXT = 'modexo-extension'
const version = chrome.runtime.getManifest().version

document.documentElement.dataset.modexoExtension = version

const post = (data: Record<string, unknown>) => window.postMessage({ source: EXT, ...data }, location.origin)

async function ask<T>(msg: ToBackground): Promise<T> {
  const r: Reply<T> | undefined = await chrome.runtime.sendMessage(msg)
  if (!r) throw new Error('The extension did not answer.')
  if (!r.ok) throw new Error(r.error)
  return r.data as T
}

window.addEventListener('message', async (ev) => {
  if (ev.source !== window || ev.origin !== location.origin) return
  const d = ev.data
  if (!d || d.source !== APP) return
  if (d.type === 'hello') {
    post({ type: 'hello', version })
    return
  }
  const reply = (ok: boolean, data?: unknown, error?: string) => post({ reply: d.id, ok, data, error })
  try {
    if (d.type === 'list') reply(true, await ask({ type: 'inbox-list' }))
    else if (d.type === 'get') {
      const c = await ask<Record<string, unknown>>({ type: 'inbox-get', id: String(d.captureId) })
      reply(true, {
        ...c,
        image: typeof c.image === 'string' && c.image ? dataUrlToBlob(c.image) : null,
        clip: typeof c.clip === 'string' && c.clip ? dataUrlToBlob(c.clip) : null,
      })
    } else if (d.type === 'remove') reply(true, await ask({ type: 'inbox-remove', id: String(d.captureId) }))
    else if (d.type === 'projects') reply(true, await ask({ type: 'projects', projects: Array.isArray(d.projects) ? d.projects : [] }))
    else reply(false, undefined, 'Unknown request.')
  } catch (err) {
    reply(false, undefined, (err as Error).message)
  }
})

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.inboxRev) post({ type: 'changed' })
})

chrome.runtime.onMessage.addListener((msg: ToTab) => {
  if (msg?.type === 'review') post({ type: 'review', id: msg.id })
  else if (msg?.type === 'inbox') post({ type: 'inbox' })
  return false
})
