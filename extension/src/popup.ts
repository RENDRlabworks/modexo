import { send, type Mode } from './shared'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

function showError(text: string) {
  const e = $('error')
  e.textContent = text
  e.hidden = false
}

async function refresh() {
  try {
    const s = await send<{ recording: number | null; count: number }>({ type: 'status' })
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
    await send({ type: 'open-app' })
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

refresh()
chrome.storage.onChanged.addListener(refresh)
