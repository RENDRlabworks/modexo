export interface Entry {
  id: string
  createdAt: number
  updatedAt: number
  name: string
  sourceUrl: string
  tags: string[]
  code: string
  /** highlight.js language id, or '' to auto detect */
  codeLang: string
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

/** Remembers a local delete until the sync server has it. */
export interface Tombstone {
  id: string
  updatedAt: number
  synced: boolean
}
