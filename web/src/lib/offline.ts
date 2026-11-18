/**
 * Offline outbox. When the device has no connection, taxpayer submissions (returns, requests, e-invoices) are kept in
 * IndexedDB on this device and sent, in order, as soon as the connection comes back. Each item belongs to the user who
 * created it and is only sent while that user is signed in. Nothing is sent to any other server.
 */
export type OutboxItem = {
  id: string; user: string; path: string; method: string; body: string | null; label: string; created: string
  status: 'waiting' | 'failed'; error?: string
}

export class QueuedError extends Error {
  queued = true
  label: string
  constructor(label: string) {
    super(`No connection: "${label}" is saved on this device and will be sent automatically when you are back online.`)
    this.label = label
  }
}

// Only these submissions may be queued; everything else needs a live connection (sign-in, payments, officer decisions…).
const QUEUEABLE: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^\/portal\/vat\/returns\/([^/]+)$/, m => `VAT return ${m[1]}`],
  [/^\/portal\/returns\/(PAYE|WHT|CIT)\/([^/]+)$/, m => `${m[1] === 'CIT' ? 'Income Tax' : m[1]} return ${m[2]}`],
  [/^\/portal\/requests$/, () => 'Request to RSL'],
  [/^\/portal\/einvoices$/, () => 'E-invoice'],
]

export function queueLabel(path: string, method: string): string | null {
  if (method.toUpperCase() !== 'POST') return null
  for (const [re, label] of QUEUEABLE) { const m = path.match(re); if (m) return label(m) }
  return null
}

const DB = 'taxguard-offline', STORE = 'outbox'
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' })
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db()
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode)
    const req = fn(t.objectStore(STORE))
    t.oncomplete = () => res(req.result)
    t.onerror = () => rej(t.error)
  })
}

const listeners = new Set<() => void>()
export function onOutboxChange(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn) } }
const changed = () => listeners.forEach(f => f())

export async function enqueue(item: Omit<OutboxItem, 'id' | 'created' | 'status'>) {
  await tx('readwrite', s => s.put({ ...item, id: crypto.randomUUID(), created: new Date().toISOString(), status: 'waiting' }))
  changed()
}
export async function outbox(user: string | null): Promise<OutboxItem[]> {
  try {
    const all = await tx<OutboxItem[]>('readonly', s => s.getAll() as IDBRequest<OutboxItem[]>)
    return all.filter(i => i.user === user).sort((a, b) => a.created.localeCompare(b.created))
  } catch { return [] }
}
export async function removeItem(id: string) { await tx('readwrite', s => s.delete(id)); changed() }

let flushing = false
/** Send waiting items for this user, oldest first. Stops at the first network error; keeps rejected items as "failed". */
export async function flush(user: string | null): Promise<{ sent: number; failed: number }> {
  if (flushing || !user || !navigator.onLine) return { sent: 0, failed: 0 }
  flushing = true
  let sent = 0, failed = 0
  try {
    for (const item of await outbox(user)) {
      if (item.status !== 'waiting') continue
      let r: Response
      try {
        r = await fetch(`/api${item.path}`, {
          method: item.method, credentials: 'same-origin', body: item.body,
          headers: { 'X-TaxGuard-CSRF': '1', ...(item.body ? { 'Content-Type': 'application/json' } : {}) },
        })
      } catch { break } // still offline
      if (r.status === 401) break // signed out: keep everything until the user signs in again
      if (r.ok) { await removeItem(item.id); sent++; continue }
      let msg = r.statusText
      try { const j = await r.json(); msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail) } catch { /* */ }
      await tx('readwrite', s => s.put({ ...item, status: 'failed', error: msg }))
      failed++
    }
  } finally { flushing = false; changed() }
  return { sent, failed }
}

/** Remove data saved for offline reading (called on sign-out so the next person on a shared device cannot see it). */
export async function clearOfflineData() {
  try { if ('caches' in window) await caches.delete('tg-api') } catch { /* */ }
}
