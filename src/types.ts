import type { ComponentType, License } from './taxonomy'

export interface CodeFile {
  /** File name shown on the tab, like "button.tsx". May be empty for a single unnamed snippet. */
  name: string
  /** highlight.js language id, or '' to auto detect */
  lang: string
  content: string
}

/** HTML and computed CSS saved from a live site, kept as a reference rather than as source. */
export interface Reference {
  html: string
  css: string
}

export interface Entry {
  id: string
  createdAt: number
  updatedAt: number
  name: string
  sourceUrl: string
  tags: string[]
  files: CodeFile[]
  /** npm package names, like "motion" or "clsx" */
  dependencies: string[]
  installCommand: string
  license: License
  type: ComponentType | ''
  tech: string[]
  reference: Reference | null
  prompts: string[]
  image: Blob
  imageW: number
  imageH: number
  /** Downscaled, uncropped copy of the screenshot used in the grid */
  thumb: Blob
  clip: Blob | null
  clipW: number
  clipH: number
  clipDuration: number
  /** Remote pathnames once uploaded by sync. Cleared when the matching media changes. */
  imagePath?: string
  thumbPath?: string
  clipPath?: string
  /** The updatedAt value last confirmed by the sync server. */
  syncedAt?: number
}

/** An entry's place in a project, with an optional note about how it is used there. */
export interface ProjectItem {
  entryId: string
  note: string
  addedAt: number
}

export interface Project {
  id: string
  createdAt: number
  updatedAt: number
  name: string
  link: string
  notes: string
  items: ProjectItem[]
  /** The updatedAt value last confirmed by the sync server. */
  syncedAt?: number
}

/** Remembers a local delete until the sync server has it. */
export interface Tombstone {
  id: string
  updatedAt: number
  synced: boolean
  /** Missing on tombstones written before projects existed, which were all entries. */
  kind?: 'entry' | 'project'
}
