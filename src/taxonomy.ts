/** Fixed component types. Keeping the list closed stops near duplicates like "bg" and "background". */
export const COMPONENT_TYPES = [
  { id: 'background', label: 'Background' },
  { id: 'text-effect', label: 'Text effect' },
  { id: 'button', label: 'Button' },
  { id: 'card', label: 'Card' },
  { id: 'hero', label: 'Hero' },
  { id: 'navigation', label: 'Navigation' },
  { id: 'footer', label: 'Footer' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'form', label: 'Form and input' },
  { id: 'modal', label: 'Modal' },
  { id: 'carousel', label: 'Carousel' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'loader', label: 'Loader' },
  { id: 'scroll-effect', label: 'Scroll effect' },
  { id: 'page-transition', label: 'Page transition' },
  { id: '3d', label: '3D and WebGL' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'testimonial', label: 'Testimonial' },
  { id: 'menu', label: 'Dock and menu' },
  { id: 'tooltip', label: 'Tooltip' },
  { id: 'badge', label: 'Badge' },
  { id: 'chart', label: 'Chart' },
  { id: 'layout', label: 'Layout section' },
  { id: 'icon-animation', label: 'Icon animation' },
  { id: 'other', label: 'Other' },
] as const

export type ComponentType = (typeof COMPONENT_TYPES)[number]['id']

const TYPE_IDS = new Set<string>(COMPONENT_TYPES.map((t) => t.id))
export const isComponentType = (v: unknown): v is ComponentType => typeof v === 'string' && TYPE_IDS.has(v)
export const typeLabel = (id: string) => COMPONENT_TYPES.find((t) => t.id === id)?.label ?? ''

export const LICENSES = [
  { id: 'unknown', label: 'Unknown' },
  { id: 'mit', label: 'MIT' },
  { id: 'open', label: 'Other open source' },
  { id: 'paid', label: 'Paid or Pro' },
] as const

export type License = (typeof LICENSES)[number]['id']

const LICENSE_IDS = new Set<string>(LICENSES.map((l) => l.id))
export const isLicense = (v: unknown): v is License => typeof v === 'string' && LICENSE_IDS.has(v)
export const licenseLabel = (id: string) => LICENSES.find((l) => l.id === id)?.label ?? 'Unknown'

/** Suggestions for the tech field. Entries can hold other values too. */
export const TECH_SUGGESTIONS = [
  'react',
  'next.js',
  'vue',
  'svelte',
  'tailwind',
  'shadcn',
  'radix',
  'motion',
  'gsap',
  'three.js',
  'react three fiber',
  'webgl',
  'glsl',
  'canvas',
  'svg',
  'lottie',
  'css only',
  'html',
]
