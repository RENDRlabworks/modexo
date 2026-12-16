import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { Control, ControlValue } from '../props'
import { CopyButton } from './CopyButton'
import { ChevronIcon } from './Icons'

/** A colour input needs #rrggbb; other colour formats show as they are and are replaced when picked. */
const hexOf = (c: string) => {
  const t = c.trim()
  if (/^#[0-9a-f]{6}$/i.test(t)) return t.toLowerCase()
  if (/^#[0-9a-f]{3}$/i.test(t)) return `#${[...t.slice(1)].map((x) => x + x).join('')}`.toLowerCase()
  if (/^#[0-9a-f]{8}$/i.test(t)) return t.slice(0, 7).toLowerCase()
  return '#000000'
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** JSX for the component with the props that were changed, ready to paste. */
export function usageCode(component: string, controls: Control[], values: Record<string, unknown>): string {
  const props = controls
    .filter((c) => c.name in values && !same(values[c.name], c.value))
    .map((c) => {
      const v = values[c.name]
      if (v === true) return c.name
      return typeof v === 'string' ? `${c.name}=${JSON.stringify(v)}` : `${c.name}={${JSON.stringify(v)}}`
    })
  if (!props.length) return `<${component} />`
  return props.length <= 2 ? `<${component} ${props.join(' ')} />` : `<${component}\n${props.map((p) => `  ${p}`).join('\n')}\n/>`
}

function Swatch({ value, label, onChange }: { value: string; label: string; onChange: (v: string) => void }) {
  return (
    <label className="swatch" style={{ ['--swatch' as string]: value }} title={value}>
      <input type="color" value={hexOf(value)} aria-label={label} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

/** Shows a number with as many decimals as its slider steps in. */
const shown = (v: number, step: number) => {
  const places = (String(step).split('.')[1] ?? '').length
  return v.toFixed(Math.min(places, 4))
}

/**
 * A number as one row that is the slider. The fill always holds the label and runs on to the
 * value, with a handle at its end and the value at the row's end. A native range input lies over
 * the track after the label, so it drags, steps with the arrow keys and reads out like any slider.
 */
function Slider({ control, value, onChange }: { control: Extract<Control, { kind: 'number' }>; value: number; onChange: (v: number) => void }) {
  const id = useId()
  const labelRef = useRef<HTMLLabelElement>(null)
  const [start, setStart] = useState(0)
  useLayoutEffect(() => {
    // Where the track starts: past the label and a little room for the handle.
    if (labelRef.current) setStart(labelRef.current.offsetLeft + labelRef.current.offsetWidth + 14)
  }, [control.label])
  const v = Math.min(control.max, Math.max(control.min, value))
  const frac = (v - control.min) / (control.max - control.min || 1)
  return (
    <div className="control control-slider" style={{ ['--start' as string]: `${start}px`, ['--frac' as string]: frac }}>
      <span className="slider-fill" aria-hidden="true" />
      <label ref={labelRef} className="control-label" htmlFor={id}>
        {control.label}
      </label>
      <span className="control-value">{shown(value, control.step)}</span>
      <input
        id={id}
        type="range"
        min={control.min}
        max={control.max}
        step={control.step}
        value={v}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}

function Field({ control, value, onChange }: { control: Control; value: ControlValue; onChange: (v: ControlValue) => void }) {
  const id = useId()
  const head = (
    <label className="control-label" htmlFor={id}>
      {control.label}
    </label>
  )
  switch (control.kind) {
    case 'number':
      return <Slider control={control} value={value as number} onChange={onChange} />
    case 'boolean':
      return (
        <div className="control">
          {head}
          <button
            id={id}
            type="button"
            role="switch"
            aria-checked={value as boolean}
            className="switch"
            onClick={() => onChange(!(value as boolean))}
          >
            <span />
          </button>
        </div>
      )
    case 'select':
      return (
        <div className="control">
          {head}
          <span className="control-select">
            <select id={id} value={value as string} onChange={(e) => onChange(e.target.value)}>
              {control.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
            <ChevronIcon size={14} />
          </span>
        </div>
      )
    case 'color':
      return (
        <div className="control">
          {head}
          <span className="control-color">
            <input id={id} className="control-field mono" value={value as string} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
            <Swatch value={value as string} label={`${control.label} colour`} onChange={onChange} />
          </span>
        </div>
      )
    case 'colors': {
      const list = value as string[]
      return (
        <div className="control">
          <span className="control-label" id={id}>
            {control.label}
          </span>
          <span className="control-swatches" role="group" aria-labelledby={id}>
            {list.map((c, i) => (
              <Swatch key={i} value={c} label={`${control.label} ${i + 1}`} onChange={(v) => onChange(list.map((x, j) => (j === i ? v : x)))} />
            ))}
          </span>
        </div>
      )
    }
    case 'text':
      return (
        <div className="control">
          {head}
          <input id={id} className="control-field" value={value as string} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
        </div>
      )
  }
}

/** The playground's controls: one per prop, with Replay, Reset, and copying the props as JSX. */
export function Customize({
  component,
  controls,
  values,
  onChange,
  onReset,
  onReplay,
  onCopyError,
}: {
  component: string
  controls: Control[]
  values: Record<string, unknown>
  onChange: (name: string, value: ControlValue) => void
  onReset: () => void
  onReplay: () => void
  onCopyError: () => void
}) {
  const changed = controls.some((c) => c.name in values && !same(values[c.name], c.value))
  return (
    <div className="playground">
      <div className="playground-head">
        <p className="detail-note">Changes show in the live preview.</p>
        <div className="playground-actions">
          <button type="button" className="btn btn-sm" onClick={onReplay} title="Start the component over, for changes it only reads when it starts">
            Replay
          </button>
          <button type="button" className="btn btn-sm" onClick={onReset} disabled={!changed}>
            Reset
          </button>
          <CopyButton text="" getText={() => usageCode(component, controls, values)} label="Copy props" onError={onCopyError} />
        </div>
      </div>
      <div className="controls">
        {controls.map((c) => (
          <Field key={c.name} control={c} value={(c.name in values ? values[c.name] : c.value) as ControlValue} onChange={(v) => onChange(c.name, v)} />
        ))}
      </div>
    </div>
  )
}
