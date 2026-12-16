/**
 * Docs pages often show a component under Preview and Code tabs, and many only put the code on
 * the page once the Code tab is opened. These open it the way a click would, wait for the code,
 * and put the page back as it was.
 */

const label = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()
const shown = (e: Element) => e.getClientRects().length > 0

export const isPreviewTab = (e: Element) => /^(preview|demo|example|result)$/i.test(label(e))
const isCodeTab = (e: Element) => /^(code|source|source code)$/i.test(label(e))
const selected = (e: Element) => e.getAttribute('aria-selected') === 'true' || e.getAttribute('data-state') === 'active'

/** The panel a tab controls, when the page says. */
export function panelOf(tab: Element): Element | null {
  const id = tab.getAttribute('aria-controls')
  return id ? document.getElementById(id) : null
}

/** The open Preview tab's panel, for finding the demo. */
export function previewPanels(): Element[] {
  return Array.from(document.querySelectorAll('[role="tab"]'))
    .filter((t) => isPreviewTab(t) && selected(t) && shown(t))
    .map(panelOf)
    .filter((p): p is Element => !!p)
}

/** Sends what a real click sends: some tab libraries switch on pointer or mouse down, others on click. */
function activate(tab: HTMLElement) {
  const o = { bubbles: true, cancelable: true, button: 0, view: window }
  tab.dispatchEvent(new PointerEvent('pointerdown', { ...o, pointerType: 'mouse', isPrimary: true }))
  tab.dispatchEvent(new MouseEvent('mousedown', o))
  tab.dispatchEvent(new PointerEvent('pointerup', { ...o, pointerType: 'mouse', isPrimary: true }))
  tab.dispatchEvent(new MouseEvent('mouseup', o))
  tab.click()
}

/** The tab list a tab sits in. */
const listOf = (tab: Element) => tab.closest('[role="tablist"]') ?? tab.parentElement

/**
 * Opens the Code tab next to the demo (or the page's first one) when its code isn't on the page
 * yet. Resolves to its panel and a function that switches back (doing nothing when it was not
 * opened here), or null when the page has no Code tab.
 */
export async function openCodeTab(
  near: Element | null,
  countCode: () => number,
): Promise<{ panel: Element | null; back: () => Promise<void> } | null> {
  const tabs = Array.from(document.querySelectorAll<HTMLElement>('[role="tab"]')).filter((t) => isCodeTab(t) && shown(t))
  if (!tabs.length) return null
  // The Code tab in the nearest box around the demo, else the first on the page.
  let tab: HTMLElement | undefined
  for (let n = near?.parentElement ?? null, i = 0; n && i < 8 && !tab; n = n.parentElement, i++) tab = tabs.find((t) => n!.contains(t))
  tab ??= tabs[0]
  const stay = { panel: panelOf(tab), back: async () => {} }
  if (selected(tab)) return stay
  // Its code is already on the page, hidden: nothing to open.
  if (panelOf(tab)?.querySelector('pre')) return stay

  const list = listOf(tab)
  const back = Array.from(list?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []).find((t) => t !== tab && selected(t))
  const before = countCode()
  activate(tab)
  // Wait for the code to arrive (some sites load it), and for it to stop changing.
  let last = -1
  let still = 0
  for (let waited = 0; waited < 6000; waited += 150) {
    await new Promise((r) => setTimeout(r, 150))
    const n = countCode()
    if (n > before && n === last) {
      if (++still >= 2) break
    } else still = 0
    last = n
  }
  return {
    panel: panelOf(tab),
    back: async () => {
      if (!back) return
      activate(back)
      await new Promise((r) => setTimeout(r, 150))
    },
  }
}
