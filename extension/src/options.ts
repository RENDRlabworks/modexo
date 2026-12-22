import { DEFAULT_APP, getAppUrl, isBuiltIn, linkApp, siteOf } from './shared'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const app = $<HTMLInputElement>('app')
const status = $('status')

function say(text: string, error = false) {
  status.textContent = text
  status.className = error ? 'error' : ''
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
  const site = siteOf(url.origin)
  try {
    // Ask for this one site only, so the extension can hand saves to the app there.
    if (!isBuiltIn(site) && !(await chrome.permissions.request({ origins: [site] }))) {
      say('Modexo needs access to that site to hand over your saves. Nothing changed.', true)
      return
    }
    await linkApp(appUrl)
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
