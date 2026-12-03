/**
 * Data-loss guards. The library lives in this browser's storage, which the browser can clear under storage
 * pressure (or, in Safari, after a stretch without visits). A library counts as protected while sync is on or a
 * full backup is less than a month old. Past NUDGE_AFTER entries, an unprotected library gets one nudge, then at
 * most one a month while it stays unprotected.
 */

const BACKUP_KEY = 'modexo:lastBackup'
const NUDGE_KEY = 'modexo:lastNudge'
export const NUDGE_AFTER = 25
const MONTH = 30 * 24 * 60 * 60 * 1000

export interface Backup {
  at: number
  /** How many entries the backup held. */
  count: number
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage blocked: the guard just shows again next time */
  }
}

export const lastBackup = () => {
  const b = read<Backup>(BACKUP_KEY)
  return b && typeof b.at === 'number' ? b : null
}

export const recordBackup = (count: number) => write(BACKUP_KEY, { at: Date.now(), count } satisfies Backup)

export const backupIsFresh = (b: Backup | null, now = Date.now()) => !!b && now - b.at < MONTH

export function shouldNudge(count: number, syncOn: boolean, now = Date.now()) {
  if (count < NUDGE_AFTER || syncOn || backupIsFresh(lastBackup(), now)) return false
  const last = read<number>(NUDGE_KEY)
  return !(typeof last === 'number' && now - last < MONTH)
}

export const recordNudge = () => write(NUDGE_KEY, Date.now())

/** Ask the browser to keep our data even under storage pressure. */
export function requestPersistence() {
  navigator.storage?.persist?.().catch(() => {})
}

/** true when the browser has promised not to clear our storage, null when it can't say. */
export async function isPersisted(): Promise<boolean | null> {
  try {
    return navigator.storage?.persisted ? await navigator.storage.persisted() : null
  } catch {
    return null
  }
}
