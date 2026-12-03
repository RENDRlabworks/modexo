import { getProjects, send, type Mode } from './shared'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

function showError(text: string) {
  const e = $('error')
  e.textContent = text
  e.hidden = false
}

let count = 0

async function refresh() {
  try {
    const s = await send<{ recording: number | null; count: number }>({ type: 'status' })
    count = s.count
    $('recording').hidden = s.recording === null
    $('count').textContent = s.count ? `${s.count} in your inbox` : 'Inbox is empty'
    $('open').textContent = s.count ? 'Review in Modexo' : 'Open Modexo'
  } catch {
    /* worker starting up */
  }
}

document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => {
  b.onclick = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (tab?.id === undefined) return
    try {
      await send({ type: 'start', mode: b.dataset.mode as Mode, tabId: tab.id })
      window.close()
    } catch (err) {
      showError((err as Error).message)
    }
  }
})

$('stop').onclick = async () => {
  await send({ type: 'clip-stop' }).catch(() => {})
  window.close()
}
$('open').onclick = async () => {
  try {
    // With captures waiting, land on the inbox instead of the library.
    await send({ type: 'open-app', inbox: count > 0 })
    window.close()
  } catch (err) {
    showError((err as Error).message)
  }
}
$('settings').onclick = () => chrome.runtime.openOptionsPage()

// Show the keyboard shortcuts the user actually has.
chrome.commands.getAll().then((cmds) => {
  for (const c of cmds) {
    const k = document.querySelector(`kbd[data-cmd="${c.name}"]`)
    if (k && c.shortcut) k.textContent = c.shortcut
  }
})

/** Save to: the projects the app last shared, keeping the last one picked. */
async function fillTarget() {
  const { projects, target } = await getProjects()
  const row = $('target-row')
  const select = $<HTMLSelectElement>('target')
  row.hidden = projects.length === 0
  const sorted = [...projects].sort((a, b) => a.name.localeCompare(b.name))
  select.replaceChildren(
    new Option('Library', ''),
    ...sorted.map((p) => new Option(p.name, p.id)),
  )
  select.value = projects.some((p) => p.id === target) ? target : ''
}
$<HTMLSelectElement>('target').onchange = (e) => {
  chrome.storage.local.set({ target: (e.target as HTMLSelectElement).value })
}

refresh()
fillTarget()
chrome.storage.onChanged.addListener((changes) => {
  refresh()
  if (changes.projects) fillTarget()
})
