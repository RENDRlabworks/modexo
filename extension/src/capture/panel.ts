import { CATEGORY_MAX, STARTERS, cleanCategory, matching, upFront } from '../../../src/categories'
import type { CaptureKind, Details, Places, Reference } from '../shared'
import type { Clip } from './clip'
import { extractReference } from './reference'
import { categoryFor, suggest } from './suggest'
import { clear, el, icon, show, takeFocus } from './ui'

/** What was taken from the page. */
export interface Shot {
  kind: CaptureKind
  url: string
  title: string
  image: string
  element: Element | null
  clip: Clip | null
}

/** What was filled in. It outlives the panel, so taking the picture again doesn't lose any of it. */
export interface Form {
  /** Null until typed or picked. Until then they are the suggestions. */
  name: string | null
  category: string | null
  notes: string
  code: string
  reference: Reference | null
  /** A project's id, or ''. */
  project: string
}

export type Outcome = 'saved' | 'closed' | 'retake'

/** The most matches to list. Past that, typing one more letter is quicker than looking. */
const MATCHES = 24

/** Names what was taken and files it. Resolves once it is saved, closed or to be taken again. */
export function savePanel(
  shot: Shot,
  form: Form,
  places: Places,
  onSave: (details: Details) => Promise<void>,
): { outcome: Promise<Outcome>; again: () => void } {
  const { categories: mine, projects } = places
  const guess = suggest(shot.element, mine)
  const start = JSON.stringify(form)
  const nameOf = () => (form.name ?? guess.name).trim()
  const categoryOf = () => form.category ?? categoryFor(nameOf(), guess.part, mine)

  let finish: (o: Outcome) => void = () => {}
  const outcome = new Promise<Outcome>((resolve) => (finish = (o) => (clear(panel), resolve(o))))

  // ---- name

  const name = el('input', {
    class: 'input',
    type: 'text',
    value: form.name ?? guess.name,
    placeholder: 'What is it?',
    maxLength: 200,
    autocomplete: 'off',
    spellcheck: false,
    ariaLabel: 'Name',
  })
  name.oninput = () => {
    form.name = name.value
    if (form.category === null) drawChips()
  }
  name.onkeydown = (e) => {
    if (e.key !== 'Enter' || e.isComposing) return
    e.preventDefault()
    void save()
  }

  // ---- category

  const chips = el('div', { class: 'chips', role: 'group', ariaLabel: 'Category' })
  const find = el('input', {
    class: 'input',
    type: 'text',
    hidden: true,
    placeholder: 'Find or name a category',
    maxLength: CATEGORY_MAX,
    autocomplete: 'off',
    spellcheck: false,
    ariaLabel: 'Find or name a category',
  })
  const all = [...mine, ...STARTERS.map((s) => s.name).filter((n) => !mine.includes(n))]

  const choose = (c: string, focus = c) => {
    form.category = c
    find.hidden = true
    find.value = ''
    drawChips(focus)
  }
  const chip = (c: string, on: boolean, next = false) =>
    el(
      'button',
      { class: next ? 'chip next' : 'chip', ariaPressed: String(on), onclick: () => choose(on ? '' : c, c) },
      el('span', { textContent: c }),
    )

  /** While looking for one, every category that fits, then the typed name as a new one. */
  const found = () => {
    const fits = matching(all.map((label) => ({ label })), find.value).map((o) => o.label)
    const typed = cleanCategory(find.value, mine)
    return { fits: fits.slice(0, MATCHES), fresh: typed && !fits.includes(typed) ? typed : '' }
  }
  /** Draws them anew, with the focus on one of them where the one that had it is gone. */
  function drawChips(focus = '') {
    const chosen = categoryOf()
    chips.classList.toggle('finding', !find.hidden)
    if (find.hidden) {
      const more = el('button', { class: 'chip add', ariaLabel: 'More categories, or a new one' }, icon('plus', 12), 'More')
      more.onclick = () => {
        find.hidden = false
        drawChips()
        find.focus()
      }
      chips.replaceChildren(...upFront(mine, chosen).map((c) => chip(c, c === chosen)), more)
      const next = focus && Array.from(chips.children).find((c) => c.textContent === focus)
      if (next) (next as HTMLElement).focus()
      return
    }
    const { fits, fresh } = found()
    const typing = !!find.value.trim()
    chips.replaceChildren(
      ...fits.map((c, i) => chip(c, c === chosen, typing && i === 0)),
      ...(fresh
        ? [el('button', { class: `chip add${fits.length ? '' : ' next'}`, onclick: () => choose(fresh) }, icon('plus', 12), el('span', { textContent: `Add “${fresh}”` }))]
        : []),
    )
  }
  find.oninput = () => drawChips()
  find.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
      e.preventDefault()
      const { fits, fresh } = found()
      if (find.value.trim()) choose(fits[0] ?? fresh)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      find.hidden = true
      find.value = ''
      drawChips('More')
    }
  }

  // ---- code, notes, and the look of what was clicked

  const code = el('textarea', { class: 'input mono', placeholder: 'Copy the code on the page and paste it here', value: form.code, spellcheck: false, ariaLabel: 'Code' })
  code.oninput = () => (form.code = code.value)
  const notes = el('textarea', { class: 'input', placeholder: 'What you like about it, or how you would use it', value: form.notes, ariaLabel: 'Notes' })
  notes.oninput = () => (form.notes = notes.value)
  const codeField = el('div', { class: 'field', hidden: !form.code }, el('span', { class: 'label', textContent: 'Code' }), code)
  const notesField = el('div', { class: 'field', hidden: !form.notes }, el('span', { class: 'label', textContent: 'Notes' }), notes)
  const reveal = (label: string, field: HTMLElement, input: HTMLElement) => {
    const b = el('button', { class: 'chip add', hidden: !field.hidden }, icon('plus', 12), label)
    b.onclick = () => {
      field.hidden = false
      b.hidden = true
      input.focus()
      input.scrollIntoView({ block: 'nearest' })
    }
    return b
  }
  // Never on its own: it is a copy of what the browser shows, not the component's source.
  const { element } = shot
  const copyable = element && !element.matches('iframe, img, video, canvas')
  if (!copyable) form.reference = null
  const look = el('button', { title: 'Copies the markup and styles of what you clicked, as the browser shows it' })
  const drawLook = () => {
    look.className = form.reference ? 'chip' : 'chip add'
    look.ariaPressed = String(!!form.reference)
    look.replaceChildren(icon(form.reference ? 'check' : 'plus', 12), 'HTML and CSS')
  }
  look.onclick = () => {
    form.reference = form.reference ? null : extractReference(element!)
    drawLook()
  }
  if (copyable) drawLook()
  const extras = el('div', { class: 'chips' }, reveal('Code', codeField, code), reveal('Notes', notesField, notes), copyable && look)

  // ---- project

  const project = el(
    'select',
    { class: 'input', ariaLabel: 'Project' },
    el('option', { value: '', textContent: 'None' }),
    ...projects.map((p) => el('option', { value: p.id, textContent: p.name })),
  )
  project.value = projects.some((p) => p.id === form.project) ? form.project : ''
  project.onchange = () => (form.project = project.value)

  // ---- saving and leaving

  const say = el('span', { class: 'say' })
  const foot = el('div', { class: 'panel-foot' })
  const saveButton = el('button', { class: 'btn accent', textContent: 'Save', onclick: () => void save() })
  const tell = (message: string, kind = '') => {
    say.textContent = message
    say.className = `say ${kind}`
    say.role = kind === 'error' ? 'alert' : null
  }
  const rest = () => {
    tell('')
    foot.replaceChildren(say, saveButton)
  }
  let busy = false
  async function save() {
    if (busy) return
    busy = true
    rest()
    saveButton.disabled = true
    saveButton.textContent = 'Saving'
    const text = form.code.trimEnd()
    const chosen = projects.find((p) => p.id === project.value) ?? null
    try {
      await onSave({
        name: nameOf(),
        category: categoryOf(),
        notes: form.notes.trim(),
        files: text.trim() ? [{ name: '', lang: '', content: text }] : [],
        reference: form.reference,
        project: chosen,
      })
      finish('saved')
    } catch (err) {
      busy = false
      saveButton.disabled = false
      saveButton.textContent = 'Save'
      tell((err as Error).message, 'error')
    }
  }
  /** Asks first when something would be lost: a clip, or anything typed or picked. */
  const close = () => {
    if (busy) return
    if (!shot.clip && JSON.stringify(form) === start) return finish('closed')
    const discard = el('button', { class: 'btn', textContent: 'Discard', onclick: () => finish('closed') })
    const keep = el('button', { class: 'btn bare', textContent: 'Keep', onclick: () => (rest(), name.focus()) })
    tell(shot.clip ? 'Discard this clip?' : 'Discard this?', 'ask')
    foot.replaceChildren(say, keep, discard)
    discard.focus()
  }
  rest()

  const about = el('span', { textContent: shot.clip ? `${Math.max(1, Math.round(shot.clip.seconds))} s clip` : '' })
  const picture = el('img', { src: shot.image, alt: '' })
  picture.onload = () => {
    if (!shot.clip) about.textContent = `${picture.naturalWidth} × ${picture.naturalHeight}`
    // As large as it is on the page, or as fits.
    picture.style.width = `${picture.naturalWidth / window.devicePixelRatio}px`
  }
  const panel = el(
    'div',
    // Focusable, so a click on it doesn't send the keys back to the page.
    { class: 'panel', role: 'dialog', ariaLabel: 'Save to Modexo', tabIndex: -1 },
    el(
      'div',
      { class: 'panel-head' },
      el('h2', { textContent: 'Save to Modexo' }),
      el('button', { class: 'btn bare icon', ariaLabel: 'Close', onclick: close }, icon('x')),
    ),
    el(
      'div',
      { class: 'panel-body' },
      el(
        'div',
        { class: 'shot' },
        el('div', { class: 'shot-view' }, picture),
        el('div', { class: 'shot-foot' }, about, el('button', { class: 'btn bare sm', textContent: 'Retake', onclick: () => finish('retake') })),
      ),
      el('div', { class: 'field' }, el('span', { class: 'label', textContent: 'Name' }), name),
      el('div', { class: 'field' }, el('span', { class: 'label', textContent: 'Category' }), find, chips),
      codeField,
      notesField,
      extras,
      projects.length > 0 && el('div', { class: 'field' }, el('span', { class: 'label', textContent: 'Project' }), project),
    ),
    foot,
  )
  panel.onkeydown = (e) => {
    if (e.defaultPrevented || e.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (say.classList.contains('ask')) {
        rest()
        name.focus()
      } else close()
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void save()
    }
  }
  drawChips()
  const again = () => {
    takeFocus(name)
    name.select()
  }
  show(panel)
  again()
  return { outcome, again }
}
