import { send, type CaptureInput, type CodeFile } from '../shared'
import { cleanInstall, findBlocks, packagesOf, type Block } from './codeblocks'
import { fetchRegistry, indexUrls, registryUrls, type Fetcher } from '../../../src/registry'
import { pickElement, shootElement } from './element'
import { el, guessName, onEscape, savedToast, screenshot, toast, ui } from './ui'

const EXT: Record<string, string> = {
  typescript: 'tsx',
  javascript: 'jsx',
  css: 'css',
  scss: 'scss',
  xml: 'html',
  json: 'json',
  bash: 'sh',
  markdown: 'md',
  python: 'py',
}

/** Reads JSON from the page's context first (same-site registries need no permission), then from the extension. */
const getJson: Fetcher = async (url) => {
  try {
    const res = await fetch(url, { credentials: 'omit' })
    if (!res.ok) throw new Error(`${res.status}`)
    return await res.json()
  } catch {
    return send({ type: 'fetch-json', url })
  }
}

/**
 * Adds the component's complete files from its library's registry, when it publishes one. Code blocks
 * that repeat a registry file are dropped in favour of the registry's copy, which has its real path.
 */
export async function withRegistry(files: CodeFile[], installCommand: string): Promise<{ files: CodeFile[]; dependencies: string[] }> {
  try {
    const same = (a: string, b: string) => a.replace(/\s+/g, '') === b.replace(/\s+/g, '')
    let found = await fetchRegistry(await registryUrls(location.href, installCommand), getJson)
    if (!found) {
      // Found by name in the library's index, which can list a TypeScript, JavaScript, Tailwind and
      // CSS variant: the one that matches most of the code the page shows, else the first
      // (TypeScript and Tailwind when there is one).
      const variants = await Promise.all((await indexUrls(location.href, getJson)).map((url) => fetchRegistry([url], getJson)))
      const overlap = (v: NonNullable<typeof found>) =>
        v.files.filter((r) => files.some((f) => same(r.content, f.content))).reduce((n, r) => n + r.content.length, 0)
      let best = -1
      for (const v of variants) {
        if (v && overlap(v) > best) {
          found = v
          best = overlap(v)
        }
      }
    }
    if (!found) return { files, dependencies: [] }
    const own = files.filter((f) => !found.files.some((r) => same(r.content, f.content)))
    return { files: [...own, ...found.files.filter((r) => !own.some((f) => f.name && f.name === r.name))], dependencies: found.dependencies }
  } catch {
    return { files, dependencies: [] }
  }
}

/** The page's code blocks, and its install commands with repeats dropped. */
export function sortBlocks() {
  const blocks = findBlocks()
  const code = blocks.filter((b) => !b.install)
  // npm, pnpm and yarn tabs often repeat the same install: keep the first of each package list.
  const installs: Block[] = []
  for (const b of blocks.filter((x) => x.install)) {
    const key = packagesOf(b.text).join(' ') || cleanInstall(b.text)
    if (!installs.some((i) => (packagesOf(i.text).join(' ') || cleanInstall(i.text)) === key)) installs.push(b)
  }
  return { code, installs }
}

/**
 * Lists every code block on the page with a tick box, then hands off to the element picker so the
 * thumbnail is just the component, not the whole page. Cancelling the picker comes back here.
 */
export function pickCode(): Promise<void> {
  return new Promise((resolve) => {
    const { code, installs } = sortBlocks()
    const picked = new Set<Block>(code)
    let install: Block | null = installs[0] ?? null
    const names = new Map<Block, string>(code.map((b) => [b, b.name]))

    const nameInput = el('input', { type: 'text', value: guessName() })
    nameInput.setAttribute('aria-label', 'Name')
    const outline = el('div', { class: 'outline' })
    outline.hidden = true
    const highlight = (b: Block | null) => {
      if (!b || b.hidden) {
        outline.hidden = true
        return
      }
      const r = b.el.getBoundingClientRect()
      outline.hidden = false
      Object.assign(outline.style, { left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` })
    }

    const body = el('div', { class: 'panel-body' })
    const saveBtn = el('button', { class: 'btn accent' })
    const count = el('span', { class: 'grow' })
    const refresh = () => {
      const n = picked.size
      saveBtn.textContent = 'Next: pick thumbnail'
      saveBtn.disabled = !n && !install
      count.textContent = n ? `${n} ${n === 1 ? 'file' : 'files'} ticked` : install ? 'Install command only' : 'Nothing ticked'
    }

    const check = (on: boolean, label: string, toggle: () => void) => {
      const c = el('button', { class: 'check', role: 'checkbox', ariaLabel: label })
      c.setAttribute('aria-checked', String(on))
      c.onclick = () => {
        toggle()
        c.setAttribute('aria-checked', c.getAttribute('aria-checked') === 'true' ? 'false' : 'true')
        c.closest('.item')?.classList.toggle('off', c.getAttribute('aria-checked') !== 'true')
        refresh()
      }
      return c
    }

    if (!code.length && !installs.length) {
      body.append(el('p', { class: 'empty', textContent: 'No code blocks on this page. If the code sits behind a "Code" tab, open that tab and try again.' }))
    }
    code.forEach((b, i) => {
      const lines = b.text.split('\n').length
      const input = el('input', { type: 'text', className: 'mono', value: b.name, placeholder: `file-${i + 1}.${EXT[b.lang] ?? 'tsx'}` })
      input.setAttribute('aria-label', `File name for block ${i + 1}`)
      input.oninput = () => names.set(b, input.value)
      const item = el(
        'div',
        { class: 'item' },
        check(true, `Keep block ${i + 1}`, () => (picked.has(b) ? picked.delete(b) : picked.add(b))),
        el(
          'div',
          { class: 'item-main' },
          el('div', { class: 'item-row' }, input, b.lang ? el('span', { class: 'tag', textContent: b.lang === 'xml' ? 'html' : b.lang }) : null),
          el('div', { class: 'item-row' }, el('span', { class: 'tag', textContent: `${lines} ${lines === 1 ? 'line' : 'lines'}` }), b.hidden ? el('span', { class: 'tag', textContent: 'Hidden on page' }) : null),
          el('pre', { class: 'preview', textContent: b.text.split('\n').slice(0, 6).join('\n') }),
        ),
      )
      item.onmouseenter = () => highlight(b)
      item.onmouseleave = () => highlight(null)
      body.append(item)
    })
    if (installs.length) {
      body.append(el('div', { class: 'panel-sub', textContent: 'Install' }))
      installs.forEach((b, i) => {
        const item = el(
          'div',
          { class: `item${i === 0 ? '' : ' off'}` },
          check(i === 0, `Keep install command ${i + 1}`, () => (install = install === b ? null : b)),
          el('div', { class: 'item-main' }, el('pre', { class: 'preview', textContent: cleanInstall(b.text) })),
        )
        body.append(item)
      })
      // Only one install command is kept: ticking another unticks the rest.
      body.querySelectorAll<HTMLButtonElement>('.check').forEach((c) => {
        if (!c.ariaLabel?.startsWith('Keep install')) return
        c.addEventListener('click', () =>
          body.querySelectorAll<HTMLButtonElement>('.check').forEach((o) => {
            if (o !== c && o.ariaLabel?.startsWith('Keep install') && c.getAttribute('aria-checked') === 'true') {
              o.setAttribute('aria-checked', 'false')
              o.closest('.item')?.classList.add('off')
            }
          }),
        )
      })
    }

    const closeBtn = el('button', { class: 'btn icon', ariaLabel: 'Close', textContent: '✕' })
    const panel = el(
      'div',
      { class: 'panel', role: 'dialog', ariaLabel: 'Pick code blocks' },
      el('div', { class: 'panel-head' }, el('h2', { textContent: 'Save code to Modexo' }), closeBtn),
      el('div', { class: 'panel-sub', textContent: `${code.length} code ${code.length === 1 ? 'block' : 'blocks'} found. Untick what you don't need.` }),
      el('div', { class: 'field' }, el('label', { textContent: 'Name' }), nameInput),
      body,
      el('div', { class: 'panel-foot' }, count, saveBtn),
    )
    ui().append(outline, panel)
    refresh()

    // While the picker is up, Escape belongs to it: it brings the panel back rather than closing it.
    let picking = false
    const finish = () => {
      offEsc()
      panel.remove()
      outline.remove()
      resolve()
    }
    closeBtn.onclick = finish
    const offEsc = onEscape(() => !picking && finish())

    saveBtn.onclick = async () => {
      const files: CodeFile[] = code
        .filter((b) => picked.has(b))
        .map((b) => ({ name: (names.get(b) ?? '').trim(), lang: b.lang, content: b.text }))
      const cmd = install ? cleanInstall(install.text) : ''
      // Looked up while the thumbnail is picked.
      const registry = withRegistry(files, cmd)
      picking = true
      panel.hidden = true
      outline.hidden = true
      const target = await pickElement({ hint: '<b>Click the component</b> to use as the thumbnail', skip: 'Use whole view' })
      picking = false
      if (!target) {
        panel.hidden = false
        return
      }
      try {
        const shot = target === 'skip' ? { image: await screenshot(), reference: null } : await shootElement(target)
        const merged = await registry
        const capture: CaptureInput = {
          kind: 'code',
          url: location.href,
          title: document.title,
          name: nameInput.value.trim(),
          image: shot.image,
          clip: '',
          files: merged.files,
          installCommand: cmd,
          dependencies: [...new Set([...(install ? packagesOf(install.text) : []), ...merged.dependencies])],
          reference: shot.reference,
        }
        const { id, project } = await send<{ id: string; project?: string }>({ type: 'save', capture })
        finish()
        const n = merged.files.length
        savedToast(id, n ? `${n} ${n === 1 ? 'file' : 'files'}` : 'Install command', project)
      } catch (err) {
        panel.hidden = false
        toast((err as Error).message, { error: true })
      }
    }
  })
}
