/**
 * Categories. A component has one, named however the person likes. The starters below are offered until a library
 * has categories of its own.
 *
 * Categories began as a fixed list of types, and the stored form still holds that list's ids for the starters
 * ("button") and the plain name for anything else. Backups, synced libraries and library folders written before or
 * after the change read each other because of it. Shared with the browser extension.
 */

/** Matches nothing. */
export const NOTHING = /(?!)/

interface Starter {
  /** What is stored. */
  id: string
  name: string
  /** One of them, so "Button" and "Buttons" don't end up side by side. */
  one: string
  /** Words that point at it in a name, link or file name. */
  words: RegExp
}

/** Most commonly saved first, which is the order they are offered in. */
export const STARTERS: Starter[] = [
  { id: 'button', name: 'Buttons', one: 'Button', words: /\b(buttons?|btn|cta)\b/ },
  { id: 'card', name: 'Cards', one: 'Card', words: /\b(cards?|tiles?)\b/ },
  { id: 'hero', name: 'Heroes', one: 'Hero', words: /\b(hero(es)?|landing|splash)\b/ },
  { id: 'navigation', name: 'Navigation', one: 'Nav', words: /\b(nav|navbar|navigation|header|top ?bar|breadcrumbs?|tabs?|sidebar)\b/ },
  { id: 'background', name: 'Backgrounds', one: 'Background', words: /\b(backgrounds?|bg|backdrop|beams?|aurora|grid pattern|dot pattern|particles|meteors|stars|noise|mesh|spotlight|waves?|ripple|vortex)\b/ },
  { id: 'text-effect', name: 'Text effects', one: 'Text effect', words: /\b(text|typewriter|typing|words?|letters?|headline|heading|title|scramble|number ticker|counter)\b/ },
  { id: 'form', name: 'Forms', one: 'Form', words: /\b(forms?|inputs?|text ?field|search ?bar|select|checkbox|toggle|switch|otp|sign ?(in|up)|login|newsletter)\b/ },
  { id: 'pricing', name: 'Pricing', one: 'Price', words: /\b(pricing|price|plans?|tiers?|subscription|billing)\b/ },
  { id: 'layout', name: 'Sections', one: 'Section', words: /\b(sections?|layout|features?|faq|logo cloud|stats|team|contact)\b/ },
  { id: 'loader', name: 'Loaders', one: 'Loader', words: /\b(loaders?|loading|spinner|skeleton|progress)\b/ },
  { id: 'carousel', name: 'Carousels', one: 'Carousel', words: /\b(carousel|slider|slideshow|marquee|ticker|swiper)\b/ },
  { id: 'menu', name: 'Menus', one: 'Menu', words: /\b(dock|menus?|dropdown|command palette|context menu|fab)\b/ },
  { id: 'testimonial', name: 'Testimonials', one: 'Testimonial', words: /\b(testimonials?|reviews?|quotes?|social proof|wall of love)\b/ },
  { id: 'gallery', name: 'Galleries', one: 'Gallery', words: /\b(gallery|bento|masonry|image grid|lightbox)\b/ },
  { id: 'chart', name: 'Charts', one: 'Chart', words: /\b(charts?|graphs?|sparklines?|donut|analytics)\b/ },
  { id: 'footer', name: 'Footers', one: 'Footer', words: /\bfooters?\b/ },
  { id: 'modal', name: 'Modals', one: 'Modal', words: /\b(modals?|dialogs?|drawer|sheet|popup|popover)\b/ },
  { id: 'cursor', name: 'Cursors', one: 'Cursor', words: /\b(cursors?|pointer|mouse trail|follow(er|ing) mouse)\b/ },
  { id: 'scroll-effect', name: 'Scroll effects', one: 'Scroll effect', words: /\b(scroll|parallax|sticky|scrollytelling)\b/ },
  { id: 'page-transition', name: 'Page transitions', one: 'Page transition', words: /\b(page transitions?|route transitions?|view transitions?)\b/ },
  { id: '3d', name: '3D', one: '3D', words: /\b(3d|three|webgl|globe|shader|r3f|tilt|perspective|isometric)\b/ },
  { id: 'tooltip', name: 'Tooltips', one: 'Tooltip', words: /\b(tooltips?|hover ?card)\b/ },
  { id: 'badge', name: 'Badges', one: 'Badge', words: /\b(badges?|pills?|chips?|labels?)\b/ },
  { id: 'icon-animation', name: 'Icons', one: 'Icon', words: /\b(icons?|lottie)\b/ },
  { id: 'other', name: 'Other', one: 'Other', words: NOTHING },
]

/** The sync server stores no more than this. */
export const CATEGORY_MAX = 40

const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' }) === 0
export const byLabel = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })

/** The name to show for a stored category. */
export const categoryFromStored = (v: string) => STARTERS.find((s) => s.id === v)?.name ?? v
/** What to store for a category. */
export const categoryToStored = (name: string) => STARTERS.find((s) => s.name === name)?.id ?? name

/** Tidies a typed name, and settles on the category that already goes by it. */
export function cleanCategory(raw: string, known: string[] = []): string {
  const name = raw.trim().replace(/\s+/g, ' ').slice(0, CATEGORY_MAX).trim()
  if (!name) return ''
  const mine = known.find((k) => same(k, name))
  if (mine) return mine
  const starter = STARTERS.find((s) => same(s.name, name) || same(s.one, name))
  if (starter) return starter.name
  // Typed all in lower case: a capital keeps the list looking like one list.
  return name === name.toLowerCase() ? name[0].toUpperCase() + name.slice(1) : name
}

/** How many are offered up front. The rest wait behind More. */
const UP_FRONT = 8

/** The few to offer up front: the person's own, most used first, then starters. The chosen one is always there. */
export function upFront(mine: string[], chosen: string): string[] {
  const names = [...mine, ...STARTERS.map((s) => s.name).filter((n) => !mine.includes(n))].slice(0, UP_FRONT)
  return chosen && !names.includes(chosen) ? [chosen, ...names.slice(0, UP_FRONT - 1)] : names
}

/** What the typed text finds: names that start with it first, then ones with a word that does, then the rest. */
export function matching<T extends { label: string }>(list: T[], text: string): T[] {
  const needle = text.trim().toLowerCase()
  if (!needle) return list
  const rank = ({ label }: T) => {
    const at = label.toLowerCase().indexOf(needle)
    return at < 0 ? -1 : at === 0 ? 0 : label[at - 1] === ' ' ? 1 : 2
  }
  return list
    .map((o) => ({ o, r: rank(o) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.o)
}
