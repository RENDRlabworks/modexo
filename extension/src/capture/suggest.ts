import { cleanTitle, guessCategory, guessName, titleParts } from '../../../src/guess'
import { isBox, rectOf } from './page'

/**
 * A name and a category to start from. Only from what every page has: its address, title and headings, and the tag
 * or role of what was clicked. Both show in the save panel before anything is saved.
 */

/** What an element says it is. */
const PARTS: [string, string][] = [
  // A header or footer inside an article or a card belongs to that, not to the page.
  ['footer:not(article *, aside *, main *, section *), [role=contentinfo]', 'footer'],
  ['nav, header:not(article *, aside *, main *, section *), [role=navigation], [role=banner]', 'navigation'],
  ['button, [role=button], input[type=submit], input[type=button]', 'button'],
  ['form, input, textarea, select, [role=form], [role=search], [role=switch], [role=checkbox], [role=slider]', 'form'],
  ['dialog, [role=dialog], [role=alertdialog]', 'modal'],
  ['[role=menu], [role=menubar], [role=listbox]', 'menu'],
  ['[role=tablist], [role=tab]', 'tabs'],
  ['[role=tooltip]', 'tooltip'],
  ['[role=progressbar]', 'loader'],
]

/** A link dressed as a button, which is what most calls to action are. */
const isButtonLink = (e: Element) => e.matches('a[href]') && !!text(e.textContent, 32) && rectOf(e).h < 90 && isBox(e)

function partOf(element: Element) {
  // Past wrappers that hold nothing else.
  for (let e: Element | null = element, n = 0; e && n < 4; e = e.childElementCount === 1 ? e.firstElementChild : null, n++) {
    const part = PARTS.find(([selector]) => e!.matches(selector))
    if (part) return part[1]
    if (isButtonLink(e)) return 'button'
  }
  return ''
}

const text = (s: string | null | undefined, longest = 60) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim()
  return t.length > 1 && t.length <= longest ? t : ''
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** "Linear" for linear.app, unless the site gives a name of its own, or writes it another way in its title. */
function siteName() {
  const own = text(document.querySelector<HTMLMetaElement>('meta[property="og:site_name"]')?.content, 24)
  if (own) return own
  // An address in numbers, or a file on this computer.
  if (!/[a-z]/i.test(location.hostname)) return location.hostname
  const parts = location.hostname.split('.')
  const last = parts.length > 2 && /^(co|com|org|net|gov|ac)$/.test(parts[parts.length - 2]) ? 3 : 2
  const name = parts[Math.max(0, parts.length - last)]
  const written = titleParts(document.title).find((t) => plain(t) === plain(name))
  return written ?? name[0].toUpperCase() + name.slice(1)
}

/** A home page, with or without a language in its address. Its headline is a slogan, not a name. */
const isHome = () => /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(location.pathname)

function nameFor(element: Element | null, part: string) {
  const h1 = text(Array.from(document.querySelectorAll('h1')).find((h) => h.getClientRects().length && text(h.textContent))?.textContent)
  const title = text(cleanTitle(document.title))
  // A page about one component: its address ends in the name, and so does its heading. Headings inside the demo
  // are only sample copy.
  const page = guessName({ sourceUrl: location.href })
  const about = page && [h1, title].find((t) => t && plain(t).includes(plain(page)))
  if (about) return about
  if (element) {
    if (part === 'button') {
      const label = text(element.getAttribute('aria-label') ?? element.textContent, 32)
      if (label) return `${label} button`
    }
    if (part === 'footer' || part === 'navigation') return `${siteName()} ${part}`.trim()
    const heading = element.querySelector('h1, h2, h3, h4')
    if (isHome() && heading?.tagName === 'H1') {
      const oneScreen = rectOf(element).h < window.innerHeight * 1.5
      return oneScreen ? `${siteName()} hero` : siteName()
    }
    const label = text(element.getAttribute('aria-label')) || text(heading?.textContent)
    if (label) return label
  }
  return isHome() ? siteName() : h1 || title || page
}

export function suggest(element: Element | null, known: string[]): { name: string; part: string; category: string } {
  const part = element ? partOf(element) : ''
  const name = nameFor(element, part)
  return { name, part, category: categoryFor(name, part, known) }
}

export const categoryFor = (name: string, part: string, known: string[]) =>
  guessCategory({ name, sourceUrl: location.href, tags: part ? [part] : [] }, known)
