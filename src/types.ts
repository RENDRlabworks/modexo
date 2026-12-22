export interface CodeFile {
  /** File name shown on the tab, like "button.tsx". May be empty for a single unnamed snippet. */
  name: string
  /** highlight.js language id, or '' to auto detect */
  lang: string
  content: string
}

/** One saved component: a picture, where it came from, and the category it is filed under. */
export interface Entry {
  id: string
  createdAt: number
  updatedAt: number
  name: string
  /** The category it is filed under, in the person's own words. Empty when it has none. */
  category: string
  /** The page it was found on. May be empty. */
  sourceUrl: string
  tags: string[]
  notes: string
  /** Code kept with it: snippets, an install line, the HTML and CSS copied from the page. */
  files: CodeFile[]
  image: Blob
  imageW: number
  imageH: number
  /** Downscaled, uncropped copy of the picture used in the grid */
  thumb: Blob
  clip: Blob | null
  clipW: number
  clipH: number
  clipDuration: number
  /** Saved by earlier versions. Not shown or edited any more, but kept through every save so nothing is lost. */
  tech: string[]
  license: string
  /** Remote pathnames once uploaded by sync. Cleared when the matching media changes. */
  imagePath?: string
  thumbPath?: string
  clipPath?: string
  /** The updatedAt value last confirmed by the sync server. */
  syncedAt?: number
}

/** A category in use, or an empty one waiting for its first component. */
export interface Category {
  name: string
  count: number
  /** Its newest component, whose picture stands for the category. */
  cover: Entry | null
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
