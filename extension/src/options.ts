import { DEFAULT_APP, getAppUrl } from './shared'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const app = $<HTMLInputElement>('app')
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
    say(`Enter a full address, like ${DEFAULT_APP}`, true)
    return
  }
  const appUrl = `${url.origin}${url.pathname.replace(/\/+$/, '')}`
  const pattern = patternFor(url.origin)
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [CUSTOM] }).catch(() => {})
    if (!builtIn().includes(pattern)) {
      // Ask for this one site only, so the extension can hand saves to the app there.
      const granted = await chrome.permissions.request({ origins: [pattern] })
      if (!granted) {
        say('Modexo needs access to that site to hand over your saves. Nothing changed.', true)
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
  void save(app.value)
})

app.placeholder = DEFAULT_APP
void getAppUrl().then((url) => (app.value = url))

void chrome.commands.getAll().then((commands) => {
  for (const c of commands) {
    const item = document.createElement('li')
    const keys = document.createElement('kbd')
    keys.textContent = c.shortcut || 'Not set'
    item.append(c.description || 'Save a component', keys)
    $('shortcuts').append(item)
  }
})
