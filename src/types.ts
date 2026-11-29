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
}
