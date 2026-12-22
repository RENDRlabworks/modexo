import type { CodeFile } from './types'
import { highlight, langForFile } from './highlight'
import { domainOf } from './media'

/**
 * A picture for a component saved without one, so the grid never has a hole in it: the first lines of its code,
 * or else the site it came from, or its name. Drawn once when it is saved and stored like any other picture.
 */

const W = 1280
const H = 960
const PAD = 72

/** The dark theme's colors. Code reads as an editor in either theme. */
const BG = '#0e0e11'
const FG = '#f4f4f5'
const MUTED = '#a1a1aa'
const LINE = '#26262c'
const KEYWORD = '#ff7ab2'
const TITLE = '#c4b5fd'
const ATTR = '#7dd3fc'
const STRING = '#bef264'
const BUILTIN = '#fdba74'
const COMMENT = '#6b7280'
const NAME = '#86efac'
const TOKENS: Record<string, string> = {
  keyword: KEYWORD,
  type: KEYWORD,
  title: TITLE,
  attr: ATTR,
  attribute: ATTR,
  literal: ATTR,
  meta: ATTR,
  number: ATTR,
  operator: ATTR,
  variable: ATTR,
  property: ATTR,
  'selector-attr': ATTR,
  'selector-class': ATTR,
  'selector-id': ATTR,
  regexp: STRING,
  string: STRING,
  built_in: BUILTIN,
  symbol: BUILTIN,
  comment: COMMENT,
  name: NAME,
  quote: NAME,
  'selector-tag': NAME,
  'selector-pseudo': NAME,
}

const SANS = '"Geist Variable", system-ui, sans-serif'
const MONO = '"Geist Mono Variable", ui-monospace, monospace'

/** Colored runs of text from highlight.js markup. */
function* runs(node: Node, color: string): Generator<[string, string]> {
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) yield [child.nodeValue ?? '', color]
    else {
      const cls = (child as Element).className.split(' ')[0].replace(/^hljs-/, '')
      yield* runs(child, TOKENS[cls] ?? color)
    }
  }
}

function drawCode(ctx: CanvasRenderingContext2D, file: CodeFile) {
  const size = 40
  const lead = 62
  ctx.font = `450 ${size}px ${MONO}`
  // Enough lines to fill the picture, without the shared indent.
  const lines = file.content.replace(/\t/g, '  ').split('\n')
  const from = Math.max(0, lines.findIndex((l) => l.trim()))
  const shown = lines.slice(from, from + Math.ceil((H - PAD) / lead))
  const indent = Math.min(...shown.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length))
  const code = shown.map((l) => l.slice(indent, indent + 80)).join('\n')
  const holder = document.createElement('template')
  holder.innerHTML = highlight(code, langForFile(file)).html
  let x = PAD
  let y = PAD + size
  for (const [text, color] of runs(holder.content, FG)) {
    ctx.fillStyle = color
    text.split('\n').forEach((part, i) => {
      if (i) {
        x = PAD
        y += lead
      }
      ctx.fillText(part, x, y)
      x += ctx.measureText(part).width
    })
  }
}

/** Shrinks text until it fits, then cuts it. */
function fit(ctx: CanvasRenderingContext2D, text: string, font: (size: number) => string, size: number, min: number) {
  const max = W - PAD * 2
  for (; size > min; size -= 4) {
    ctx.font = font(size)
    if (ctx.measureText(text).width <= max) return text
  }
  ctx.font = font(min)
  let cut = text
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1)
  return cut === text ? text : `${cut.trimEnd()}…`
}

function drawLabel(ctx: CanvasRenderingContext2D, title: string, sub: string) {
  ctx.textAlign = 'center'
  ctx.fillStyle = FG
  const y = sub ? H / 2 - 6 : H / 2 + 30
  ctx.fillText(fit(ctx, title, (s) => `600 ${s}px ${SANS}`, 104, 56), W / 2, y)
  if (sub) {
    ctx.fillStyle = MUTED
    ctx.fillText(fit(ctx, sub, (s) => `400 ${s}px ${SANS}`, 48, 40), W / 2, y + 92)
  }
}

interface From {
  name: string
  sourceUrl: string
  files: CodeFile[]
}

export async function makeTile({ name, sourceUrl, files }: From): Promise<Blob> {
  await Promise.all([document.fonts.load(`600 80px ${SANS}`), document.fonts.load(`450 40px ${MONO}`)]).catch(() => {})
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, W, H)
  const code = files.find((f) => f.content.trim())
  if (code) drawCode(ctx, code)
  else if (sourceUrl) {
    const path = sourceUrl.replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '').replace(/\/$/, '')
    drawLabel(ctx, domainOf(sourceUrl), path)
  } else drawLabel(ctx, name || 'Untitled', '')
  // A hairline frame, so the picture still has an edge where the page behind it is the same color.
  ctx.strokeStyle = LINE
  ctx.lineWidth = 4
  ctx.strokeRect(2, 2, W - 4, H - 4)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw a picture.'))), 'image/png'),
  )
}
