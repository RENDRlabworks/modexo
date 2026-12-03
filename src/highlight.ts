import hljs from 'highlight.js/lib/core'
import xml from 'highlight.js/lib/languages/xml'
import css from 'highlight.js/lib/languages/css'
import scss from 'highlight.js/lib/languages/scss'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import json from 'highlight.js/lib/languages/json'
import bash from 'highlight.js/lib/languages/bash'
import swift from 'highlight.js/lib/languages/swift'
import kotlin from 'highlight.js/lib/languages/kotlin'
import python from 'highlight.js/lib/languages/python'
import markdown from 'highlight.js/lib/languages/markdown'

hljs.registerLanguage('xml', xml)
hljs.registerLanguage('css', css)
hljs.registerLanguage('scss', scss)
hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('json', json)
hljs.registerLanguage('bash', bash)
hljs.registerLanguage('swift', swift)
hljs.registerLanguage('kotlin', kotlin)
hljs.registerLanguage('python', python)
hljs.registerLanguage('markdown', markdown)

export const LANGUAGES: { id: string; label: string }[] = [
  { id: '', label: 'Auto detect' },
  { id: 'xml', label: 'HTML' },
  { id: 'css', label: 'CSS' },
  { id: 'scss', label: 'SCSS' },
  { id: 'javascript', label: 'JavaScript / JSX' },
  { id: 'typescript', label: 'TypeScript / TSX' },
  { id: 'json', label: 'JSON' },
  { id: 'bash', label: 'Shell' },
  { id: 'swift', label: 'Swift' },
  { id: 'kotlin', label: 'Kotlin' },
  { id: 'python', label: 'Python' },
  { id: 'markdown', label: 'Markdown' },
]

export function languageLabel(id: string) {
  return LANGUAGES.find((l) => l.id === id)?.label.split(' /')[0] ?? id
}

export function highlight(code: string, lang: string): { html: string; lang: string } {
  if (lang && hljs.getLanguage(lang)) {
    return { html: hljs.highlight(code, { language: lang, ignoreIllegals: true }).value, lang }
  }
  const r = hljs.highlightAuto(code)
  return { html: r.value, lang: r.language ?? '' }
}

const BY_EXTENSION: Record<string, string> = {
  html: 'xml',
  htm: 'xml',
  svg: 'xml',
  vue: 'xml',
  svelte: 'xml',
  css: 'css',
  scss: 'scss',
  sass: 'scss',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  json: 'json',
  sh: 'bash',
  swift: 'swift',
  kt: 'kotlin',
  py: 'python',
  md: 'markdown',
  mdx: 'markdown',
}

/** The language set on a file, or one guessed from its extension, or '' to auto detect. */
export function langForFile(f: { name: string; lang: string }) {
  if (f.lang) return f.lang
  const ext = f.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]
  return (ext && BY_EXTENSION[ext]) || ''
}
