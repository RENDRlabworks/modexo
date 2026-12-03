import { DEFAULT_SETTINGS, getSettings } from './shared'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const app = $<HTMLInputElement>('app')
const review = $<HTMLInputElement>('review')
const status = $('status')

const CUSTOM = 'bridge-custom'

function say(text: string, error = false) {
  status.textContent = text
  status.className = error ? 'error' : ''
}

/** Origins the bridge reaches without asking, from the manifest. */
const builtIn = () => (chrome.runtime.getManifest().content_scripts ?? []).flatMap((c) => c.matches ?? [])

function patternFor(origin: string) {
  const u = new URL(origin)
  // Match patterns can't hold a port; the host covers every port.
  return `${u.protocol}//${u.hostname}/*`
}

async function save(raw: string) {
  let url: URL
  try {
    url = new URL(raw.trim())
    if (!/^https?:$/.test(url.protocol)) throw new Error()
  } catch {
    say('Enter a full address, like https://modexo.dev', true)
    return
  }
  const appUrl = `${url.origin}${url.pathname.replace(/\/+$/, '')}`
  const pattern = patternFor(url.origin)
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [CUSTOM] }).catch(() => {})
    if (!builtIn().includes(pattern)) {
      // Ask for this one site only, so the extension can hand captures to the app there.
      const granted = await chrome.permissions.request({ origins: [pattern] })
      if (!granted) {
        say('Modexo needs access to that site to hand over captures. Nothing changed.', true)
        return
      }
      await chrome.scripting.registerContentScripts([
        { id: CUSTOM, matches: [pattern], js: ['bridge.js'], runAt: 'document_start', persistAcrossSessions: true },
      ])
    }
    await chrome.storage.local.set({ appUrl })
    app.value = appUrl
    say('Saved. Reload any open Modexo tab so it sees the extension.')
  } catch (err) {
    say((err as Error).message, true)
  }
}

$('form').addEventListener('submit', (e) => {
  e.preventDefault()
  save(app.value)
})
review.addEventListener('change', () => chrome.storage.local.set({ reviewNow: review.checked }))

getSettings().then((s) => {
  app.value = s.appUrl
  app.placeholder = DEFAULT_SETTINGS.appUrl
  review.checked = s.reviewNow
})

chrome.commands.getAll().then((cmds) => {
  const list = $('shortcuts')
  for (const c of cmds) {
    if (!c.description) continue
    const li = document.createElement('li')
    li.textContent = `${c.description}: ${c.shortcut || 'not set'}`
    list.append(li)
  }
})
