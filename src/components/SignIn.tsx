import { useState } from 'react'
import { Sheet } from './Sheet'

export function SignIn({ onSignIn, onClose }: { onSignIn: (passcode: string) => Promise<void>; onClose: () => void }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState(false)

  const submit = async () => {
    if (!value.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      await onSignIn(value)
      setClosing(true)
    } catch (err) {
      setError((err as Error).message || 'Could not sign in.')
      setBusy(false)
    }
  }

  return (
    <Sheet
      title="Sync across devices"
      onClose={onClose}
      closing={closing}
      footer={
        <>
          <span />
          <button type="button" className="btn btn-primary" disabled={!value.trim() || busy} onClick={submit}>
            {busy ? 'Signing in' : 'Sign in'}
          </button>
        </>
      }
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <p className="sheet-copy">
          Enter your library passcode. Everything on this device merges with your synced library, and changes on any
          signed in device show up everywhere.
        </p>
        <div className="field">
          <label className="label" htmlFor="f-pass">
            Passcode
          </label>
          <input
            id="f-pass"
            data-autofocus
            className={`input${error ? ' has-error' : ''}`}
            type="password"
            autoComplete="current-password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            enterKeyHint="go"
          />
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
