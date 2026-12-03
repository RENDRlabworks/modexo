import type { CodeFile, Reference } from './types'
import { COMPONENT_TYPES, isComponentType, TECH_SUGGESTIONS, type ComponentType } from './taxonomy'

/**
 * AI fill with the person's own key. The key stays in this browser (localStorage) and requests
 * go straight from the browser to the provider, so Modexo never sees the key or the content.
 *
 * Providers: Anthropic, or any OpenAI-compatible endpoint (OpenAI, OpenRouter, a local Ollama).
 */

export type Provider = 'anthropic' | 'openai'

export interface AiSettings {
  provider: Provider
  apiKey: string
  /** Empty means the provider's default (Anthropic only). */
  model: string
  /** OpenAI-compatible only. */
  baseUrl: string
}

export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5'
export const DEFAULT_OPENAI_BASE = 'https://api.openai.com/v1'

const KEY = 'modexo:ai'
const EMPTY: AiSettings = { provider: 'anthropic', apiKey: '', model: '', baseUrl: '' }

export function loadAi(): AiSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!raw || typeof raw !== 'object') return EMPTY
    return {
      provider: raw.provider === 'openai' ? 'openai' : 'anthropic',
      apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : '',
      model: typeof raw.model === 'string' ? raw.model : '',
      baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl : '',
    }
  } catch {
    return EMPTY
  }
}

export function saveAi(s: AiSettings) {
  try {
    if (!s.apiKey.trim() && !(s.provider === 'openai' && s.baseUrl.trim())) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // Private windows can refuse storage; the settings then last for this page only.
  }
  window.dispatchEvent(new Event('modexo:ai'))
}

/** True when there is enough to make a request. A local endpoint may need no key. */
export function aiReady(s: AiSettings) {
  if (s.provider === 'anthropic') return !!s.apiKey.trim()
  return !!s.model.trim() && (!!s.apiKey.trim() || isLocal(s.baseUrl))
}

const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?/i.test(url.trim())

export const modelOf = (s: AiSettings) => s.model.trim() || (s.provider === 'anthropic' ? DEFAULT_ANTHROPIC_MODEL : '')

// ---------------------------------------------------------------- request

export interface AiInput {
  image: Blob | null
  name: string
  sourceUrl: string
  tags: string[]
  tech: string[]
  files: CodeFile[]
  dependencies: string[]
  reference: Reference | null
}

export interface AiResult {
  name: string
  type: ComponentType | ''
  tech: string[]
  prompt: string
}

const SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    type: { type: 'string', enum: COMPONENT_TYPES.map((t) => t.id) },
    tech: { type: 'array', items: { type: 'string' } },
    prompt: { type: 'string' },
  },
  required: ['name', 'type', 'tech', 'prompt'],
  additionalProperties: false,
}

const SYSTEM = `You fill in details for one entry in Modexo, a personal library of UI components a designer or developer saved from the web. You get a screenshot of the component and, when there is one, its code, the page it came from and an HTML and CSS reference copied from the live page.

Return:
- name: what the component is, in 2 to 4 words, sentence case, like "Glowing pricing toggle" or "Aurora background". Describe the component itself. Never use the site, brand or library name.
- type: the one value from the list that fits best. Use "other" only when nothing fits.
- tech: the technologies the code or reference shows, lowercase, chosen from this list when one fits: ${TECH_SUGGESTIONS.join(', ')}. Include only what the evidence supports. With no code, give only what the reference clearly shows, or an empty list.
- prompt: a self-contained prompt that an AI coding tool could follow to recreate this component from scratch, without seeing the screenshot. Cover layout and structure, colors as hex values, typography, spacing, radius, shadows, motion (what moves, duration, easing, trigger), interaction states and how it adapts to small screens. Say which tech to build it with. 120 to 220 words, plain prose in one or two paragraphs. Never mention the source site, brand or library. Do not use em dashes.`

/** Caps that keep a request small: about 8,000 tokens of code and 3,000 of reference. */
const CODE_CAP = 32_000
const REF_CAP = 12_000

function clip(text: string, cap: number) {
  return text.length > cap ? `${text.slice(0, cap)}\n[cut here: ${text.length - cap} more characters not sent]` : text
}

function describe(input: AiInput) {
  const lines: string[] = []
  if (input.sourceUrl) lines.push(`Saved from: ${input.sourceUrl}`)
  if (input.name) lines.push(`Name so far: ${input.name}`)
  if (input.tags.length) lines.push(`Tags: ${input.tags.join(', ')}`)
  if (input.tech.length) lines.push(`Tech so far: ${input.tech.join(', ')}`)
  if (input.dependencies.length) lines.push(`Dependencies: ${input.dependencies.join(', ')}`)
  const code = input.files
    .filter((f) => f.content.trim())
    .map((f) => `--- ${f.name || 'code'} ---\n${f.content}`)
    .join('\n\n')
  if (code) lines.push(`\nCode:\n${clip(code, CODE_CAP)}`)
  if (input.reference) {
    const ref = `HTML:\n${input.reference.html}\n\nCSS:\n${input.reference.css}`
    lines.push(`\nReference copied from the live page:\n${clip(ref, REF_CAP)}`)
  }
  if (!code && !input.reference) lines.push('\nThere is no code; work from the screenshot.')
  lines.push('\nFill in the details for this component.')
  return lines.join('\n')
}

/** A JPEG no larger than 1280px on its long side: plenty for reading a UI, and cheap to send. */
async function shrink(image: Blob): Promise<{ data: string; mediaType: 'image/jpeg' }> {
  const bmp = await createImageBitmap(image)
  const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * scale))
  const h = Math.max(1, Math.round(bmp.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const url = canvas.toDataURL('image/jpeg', 0.85)
  return { data: url.slice(url.indexOf(',') + 1), mediaType: 'image/jpeg' }
}

function tidy(raw: unknown): AiResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const name = typeof r.name === 'string' ? r.name.trim().replace(/[.\s]+$/, '').slice(0, 80) : ''
  const type = isComponentType(r.type) ? r.type : ''
  const tech = Array.isArray(r.tech)
    ? Array.from(new Set(r.tech.filter((t): t is string => typeof t === 'string').map((t) => t.trim().toLowerCase()).filter(Boolean))).slice(0, 8)
    : []
  const prompt = typeof r.prompt === 'string' ? r.prompt.trim().replace(/\s*\u2014\s*/g, ', ') : ''
  return { name, type, tech, prompt }
}

/** Models with server-side refusal fallback; a refused request is re-run on another model. */
const FALLBACK_MODELS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5'])

async function anthropicFill(s: AiSettings, input: AiInput, signal: AbortSignal): Promise<AiResult> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  // The key belongs to the person using this browser, so calling from the browser is the point.
  const client = new Anthropic({ apiKey: s.apiKey.trim(), dangerouslyAllowBrowser: true, maxRetries: 1 })
  const model = modelOf(s)
  const content: Array<
    | { type: 'image'; source: { type: 'base64'; media_type: 'image/jpeg'; data: string } }
    | { type: 'text'; text: string }
  > = []
  if (input.image) {
    const img = await shrink(input.image)
    content.push({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } })
  }
  content.push({ type: 'text', text: describe(input) })
  const fallback = FALLBACK_MODELS.has(model)
  try {
    const res = await client.beta.messages.create(
      {
        model,
        max_tokens: 16000,
        system: SYSTEM,
        messages: [{ role: 'user', content }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      },
      { signal },
    )
    if (res.stop_reason === 'refusal') throw new Error('The model declined to describe this one. Fill it in by hand.')
    if (res.stop_reason === 'max_tokens') throw new Error('The answer was cut off. Try again.')
    const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
    return tidy(JSON.parse(text))
  } catch (err) {
    throw friendly(err, Anthropic)
  }
}

function friendly(err: unknown, Anthropic: typeof import('@anthropic-ai/sdk').default): Error {
  if (err instanceof Anthropic.APIUserAbortError) return new Error('Stopped.')
  if (err instanceof Anthropic.AuthenticationError) return new Error('Anthropic did not accept the API key. Check it in AI settings.')
  if (err instanceof Anthropic.PermissionDeniedError) return new Error('This API key cannot use that model. Check AI settings.')
  if (err instanceof Anthropic.NotFoundError) return new Error('Anthropic does not know that model name. Check AI settings.')
  if (err instanceof Anthropic.RateLimitError) return new Error('Anthropic is rate limiting this key. Wait a moment and try again.')
  if (err instanceof Anthropic.BadRequestError) {
    const msg = err.message.toLowerCase()
    if (msg.includes('credit') || msg.includes('billing')) return new Error('The Anthropic account behind this key is out of credit.')
    return new Error(`Anthropic rejected the request: ${err.message}`)
  }
  if (err instanceof Anthropic.APIConnectionError) return new Error('Could not reach Anthropic. Check the connection and try again.')
  if (err instanceof Anthropic.APIError) return new Error(`Anthropic had a problem (${err.status ?? 'no status'}). Try again.`)
  if (err instanceof SyntaxError) return new Error('The answer was not in the expected shape. Try again.')
  return err instanceof Error ? err : new Error(String(err))
}

/** Pulls the first JSON object out of a reply that may wrap it in a code fence or prose. */
function parseLoose(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const body = fenced ? fenced[1] : text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start === -1 || end <= start) throw new SyntaxError('no JSON object')
  return JSON.parse(body.slice(start, end + 1))
}

async function openaiFill(s: AiSettings, input: AiInput, signal: AbortSignal): Promise<AiResult> {
  const base = (s.baseUrl.trim() || DEFAULT_OPENAI_BASE).replace(/\/+$/, '')
  const parts: unknown[] = [{ type: 'text', text: describe(input) }]
  if (input.image) {
    const img = await shrink(input.image)
    parts.unshift({ type: 'image_url', image_url: { url: `data:${img.mediaType};base64,${img.data}` } })
  }
  const system = `${SYSTEM}\n\nAnswer with only a JSON object with the keys name, type, tech and prompt. type is one of: ${COMPONENT_TYPES.map((t) => t.id).join(', ')}.`
  const body = (format: unknown) =>
    JSON.stringify({
      model: s.model.trim(),
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: parts },
      ],
      ...(format ? { response_format: format } : {}),
    })
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (s.apiKey.trim()) headers.authorization = `Bearer ${s.apiKey.trim()}`

  const send = async (format: unknown) => {
    try {
      return await fetch(`${base}/chat/completions`, { method: 'POST', headers, body: body(format), signal })
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw new Error('Stopped.')
      throw new Error(
        isLocal(base)
          ? 'Could not reach the local model. Check it is running and allows requests from this site.'
          : `Could not reach ${new URL(base).host}. Check the address and the connection.`,
      )
    }
  }
  let res = await send({ type: 'json_schema', json_schema: { name: 'entry_details', schema: SCHEMA, strict: true } })
  // Not every compatible server takes a schema. Ask again for plain JSON before giving up.
  if (res.status === 400 || res.status === 422) res = await send({ type: 'json_object' })
  if (res.status === 400 || res.status === 422) res = await send(null)
  if (!res.ok) {
    let detail = ''
    try {
      const j = await res.json()
      detail = j?.error?.message ?? j?.message ?? ''
    } catch {
      // No JSON body.
    }
    if (res.status === 401 || res.status === 403) throw new Error('The provider did not accept the API key. Check it in AI settings.')
    if (res.status === 404) throw new Error(`The provider does not know the model "${s.model.trim()}". Check AI settings.`)
    if (res.status === 429) throw new Error('The provider is rate limiting this key. Wait a moment and try again.')
    throw new Error(`The provider said no (${res.status})${detail ? `: ${detail}` : '.'}`)
  }
  const data = await res.json()
  const text: string = data?.choices?.[0]?.message?.content ?? ''
  if (!text) throw new Error('The model sent back an empty answer. Try again, or try a model that reads images.')
  try {
    return tidy(parseLoose(text))
  } catch {
    throw new Error('The answer was not in the expected shape. Try again, or try a stronger model.')
  }
}

export function aiFill(s: AiSettings, input: AiInput, signal: AbortSignal): Promise<AiResult> {
  return s.provider === 'anthropic' ? anthropicFill(s, input, signal) : openaiFill(s, input, signal)
}
