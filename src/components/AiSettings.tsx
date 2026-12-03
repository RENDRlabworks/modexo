import { useEffect, useState } from 'react'
import { aiReady, DEFAULT_ANTHROPIC_MODEL, DEFAULT_OPENAI_BASE, loadAi, saveAi, type AiSettings, type Provider } from '../ai'
import { Sheet } from './Sheet'

/** The saved AI settings, kept current when they change anywhere on the page. */
export function useAiSettings() {
  const [s, setS] = useState(loadAi)
  useEffect(() => {
    const on = () => setS(loadAi())
    window.addEventListener('modexo:ai', on)
    window.addEventListener('storage', on)
    return () => {
      window.removeEventListener('modexo:ai', on)
      window.removeEventListener('storage', on)
    }
  }, [])
  return s
}

const PROVIDERS: { id: Provider; label: string }[] = [
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'openai', label: 'OpenAI-compatible' },
]

interface FieldsProps {
  value: AiSettings
  onChange: (s: AiSettings) => void
  idPrefix: string
}

function AiFields({ value, onChange, idPrefix }: FieldsProps) {
  const set = (patch: Partial<AiSettings>) => onChange({ ...value, ...patch })
  const openai = value.provider === 'openai'
  return (
    <>
      <div className="field">
        <span className="label">Provider</span>
        <div className="segmented segmented-block" role="radiogroup" aria-label="Provider">
          {PROVIDERS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={value.provider === p.id}
              className={value.provider === p.id ? 'is-on' : ''}
              onClick={() => set({ provider: p.id })}
            >
              {p.label}
            </button>
          ))}
        </div>
        {openai && <p className="form-note">OpenAI, OpenRouter, or a local model in Ollama or LM Studio. Use a model that reads images.</p>}
      </div>
      {openai && (
        <div className="field">
          <label className="label" htmlFor={`${idPrefix}-base`}>
            Address
          </label>
          <input
            id={`${idPrefix}-base`}
            className="input mono"
            type="url"
            placeholder={DEFAULT_OPENAI_BASE}
            value={value.baseUrl}
            onChange={(e) => set({ baseUrl: e.target.value })}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
      )}
      <div className="field">
        <label className="label" htmlFor={`${idPrefix}-key`}>
          API key {openai && <span className="hint">Not needed for a local model</span>}
        </label>
        <input
          id={`${idPrefix}-key`}
          className="input mono"
          type="password"
          autoComplete="off"
          placeholder={openai ? 'sk-...' : 'sk-ant-...'}
          value={value.apiKey}
          onChange={(e) => set({ apiKey: e.target.value })}
          spellCheck={false}
        />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${idPrefix}-model`}>
          Model {!openai && <span className="hint">Optional</span>}
        </label>
        <input
          id={`${idPrefix}-model`}
          className="input mono"
          placeholder={openai ? 'The model name the provider uses' : DEFAULT_ANTHROPIC_MODEL}
          value={value.model}
          onChange={(e) => set({ model: e.target.value })}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
      </div>
      <p className="form-note">
        Your key stays in this browser. When you fill an entry, its screenshot, link and code go straight from this
        browser to the provider, billed to your key. Modexo never sees them.
      </p>
    </>
  )
}

/** Inline setup inside the add form, shown the first time someone asks for AI fill. */
export function AiSetupInline({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(loadAi)
  return (
    <div
      className="ai-setup"
      // This sits inside the entry form: Enter here must not save the entry.
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !(e.metaKey || e.ctrlKey)) {
          e.preventDefault()
          e.stopPropagation()
          if (aiReady(draft)) {
            saveAi(draft)
            onSaved()
          }
        }
      }}
    >
      <div className="ai-setup-head">
        <strong>Set up AI fill</strong>
        <span>Name, type, tech and a recreate prompt from the screenshot and code, with your own API key.</span>
      </div>
      <AiFields value={draft} onChange={setDraft} idPrefix="ai-inline" />
      <div className="ai-setup-actions">
        <button type="button" className="btn btn-sm btn-invisible" onClick={onCancel}>
          Not now
        </button>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!aiReady(draft)}
          onClick={() => {
            saveAi(draft)
            onSaved()
          }}
        >
          Save and fill
        </button>
      </div>
    </div>
  )
}

/** The same settings as a sheet, opened from the library menu or the command palette. */
export function AiSettingsSheet({ onClose, onSaved }: { onClose: () => void; onSaved: (text: string) => void }) {
  const [saved] = useState(loadAi)
  const [draft, setDraft] = useState(saved)
  const [closing, setClosing] = useState(false)
  const changed = JSON.stringify(draft) !== JSON.stringify(saved)
  const hasSaved = aiReady(saved)
  return (
    <Sheet
      title="AI fill"
      onClose={onClose}
      closing={closing}
      dirty={changed}
      footer={
        <>
          {hasSaved ? (
            <button
              type="button"
              className="btn btn-danger-text"
              onClick={() => {
                saveAi({ provider: 'anthropic', apiKey: '', model: '', baseUrl: '' })
                onSaved('AI fill turned off. The key is gone from this browser.')
                setClosing(true)
              }}
            >
              Remove key
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={!aiReady(draft) || !changed}
            onClick={() => {
              saveAi(draft)
              onSaved('AI fill is ready')
              setClosing(true)
            }}
          >
            Save
          </button>
        </>
      }
    >
      <form className="form" onSubmit={(e) => e.preventDefault()}>
        <p className="sheet-copy">
          Fill in a component's name, type, tech and a prompt that recreates it, from its screenshot and code. Uses your
          own API key. Without one, Modexo still fills what it can read from the code and link.
        </p>
        <AiFields value={draft} onChange={setDraft} idPrefix="ai" />
      </form>
    </Sheet>
  )
}
