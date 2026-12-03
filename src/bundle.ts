import type { Entry } from './types'
import { langForFile } from './highlight'
import { licenseLabel, typeLabel } from './taxonomy'

/** Markdown code fence names for highlight.js ids. */
const FENCE: Record<string, string> = { xml: 'html', javascript: 'jsx', typescript: 'tsx' }

function fence(content: string, lang: string) {
  // Use a fence longer than any backtick run inside the content.
  const longest = Math.max(2, ...(content.match(/`+/g) ?? []).map((m) => m.length))
  const ticks = '`'.repeat(longest + 1)
  return `${ticks}${FENCE[lang] ?? lang}\n${content}\n${ticks}`
}

export function installFor(e: Pick<Entry, 'installCommand' | 'dependencies'>) {
  return e.installCommand || (e.dependencies.length ? `npm i ${e.dependencies.join(' ')}` : '')
}

/**
 * One markdown document with everything an AI coding tool needs to rebuild the component:
 * what it is, where it came from, how to install it, every file, and the prompts.
 */
export function entryBundle(e: Entry): string {
  const out: string[] = []
  out.push(`# ${e.name || 'Component'}`)
  const facts = [
    `Source: ${e.sourceUrl}`,
    e.type && `Type: ${typeLabel(e.type)}`,
    e.tech.length > 0 && `Tech: ${e.tech.join(', ')}`,
    e.license !== 'unknown' && `License: ${licenseLabel(e.license)}`,
  ].filter(Boolean)
  out.push(facts.map((f) => `- ${f}`).join('\n'))
  if (e.prompts.length) {
    out.push('## What to build')
    out.push(e.prompts.join('\n\n'))
  }
  const install = installFor(e)
  if (install) {
    out.push('## Install')
    out.push(fence(install, 'bash'))
  }
  if (e.files.length) {
    out.push(e.files.length > 1 ? '## Files' : '## Code')
    for (const f of e.files) {
      if (f.name) out.push(`### ${f.name}`)
      out.push(fence(f.content, langForFile(f)))
    }
  }
  if (e.reference) {
    out.push('## Reference from the live site')
    out.push('Rendered markup and computed styles, for matching the look. Not production source.')
    if (e.reference.html) out.push(fence(e.reference.html, 'html'))
    if (e.reference.css) out.push(fence(e.reference.css, 'css'))
  }
  return out.join('\n\n') + '\n'
}
