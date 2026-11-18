export type User = { username: string; full_name: string; role: string; tin?: string | null; mfa_enabled?: boolean; mfa_required?: boolean }

/**
 * Session security model
 * - The session token lives in an HttpOnly, SameSite=Strict cookie set by the server: page scripts never see it.
 * - Every request sends the X-TaxGuard-CSRF header; the server rejects writes without it.
 * - Only non-secret profile info (name, role) is kept in localStorage so the installed app can reopen offline;
 *   it is removed on sign-out together with any data saved for offline reading.
 */
import { clearOfflineData, enqueue, QueuedError, queueLabel } from './offline'
const USER_KEY = 'tg_user'
const CSRF = { 'X-TaxGuard-CSRF': '1' }

function safeGet(k: string): string | null {
  try { return localStorage.getItem(k) ?? sessionStorage.getItem(k) } catch { return null }
}
function safeSet(k: string, v: string | null) {
  try {
    sessionStorage.removeItem(k) // older builds kept it per tab
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
  } catch { /* storage blocked */ }
}

export const session = {
  user: (): User | null => { const u = safeGet(USER_KEY); try { return u ? JSON.parse(u) : null } catch { return null } },
  set(user: User) { safeSet(USER_KEY, JSON.stringify(user)) },
  clear() { safeSet(USER_KEY, null) },
}

export class ApiError extends Error {
  status: number
  constructor(status: number, msg: string) { super(msg); this.status = status }
}

export async function api<T = any>(path: string, opts: RequestInit & { json?: unknown; bearer?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { ...CSRF, ...(opts.headers as Record<string, string> || {}) }
  if (opts.bearer) headers['Authorization'] = `Bearer ${opts.bearer}` // short-lived 2-step login token only
  let body = opts.body
  if (opts.json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.json) }
  // Offline: keep allowed taxpayer submissions in the outbox and send them when the connection returns
  const label = queueLabel(path, opts.method || 'GET')
  const user = session.user()?.username
  const queue = async () => {
    await enqueue({ user: user!, path, method: 'POST', body: typeof body === 'string' ? body : null, label: label! })
    throw new QueuedError(label!)
  }
  if (label && user && typeof navigator !== 'undefined' && navigator.onLine === false) return queue()
  let r: Response
  try {
    r = await fetch(`/api${path}`, { ...opts, headers, body, credentials: 'same-origin' })
  } catch {
    if (label && user) return queue()
    throw new ApiError(0, (opts.method || 'GET').toUpperCase() === 'GET'
      ? 'No connection, and this page has not been saved for offline use yet. Open it once while online.'
      : 'No connection. Please try again when you are back online.')
  }
  if (r.status === 401 && !path.startsWith('/auth/')) {
    let msg = 'Session ended'
    try { msg = (await r.clone().json()).detail } catch { /* */ }
    session.clear()
    window.location.href = `/login?reason=${encodeURIComponent(msg)}`
  }
  if (!r.ok) {
    let msg = r.statusText
    try { const j = await r.json(); msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail) } catch { /* */ }
    throw new ApiError(r.status, msg)
  }
  return r.json()
}

export async function logout(reason?: string) {
  try { await api('/auth/logout', { method: 'POST' }) } catch { /* already gone */ }
  await clearOfflineData()
  session.clear()
  window.location.href = reason ? `/login?reason=${encodeURIComponent(reason)}` : '/login'
}

export async function apiBlobUrl(path: string): Promise<string> {
  const r = await fetch(`/api${path}`, { headers: CSRF, credentials: 'same-origin' })
  if (!r.ok) throw new ApiError(r.status, r.statusText)
  return URL.createObjectURL(await r.blob())
}

/** Client-side compression for weak connections: max 1600px, JPEG q=0.8 */
export async function compressImage(file: File, maxSide = 1600, quality = 0.8): Promise<{ blob: Blob; before: number; after: number }> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  const blob: Blob = await new Promise(res => c.toBlob(b => res(b!), 'image/jpeg', quality))
  return { blob, before: file.size, after: blob.size }
}

/** Sign out automatically after `minutes` without keyboard/mouse/touch activity (server enforces it too). */
export function startIdleTimer(minutes: number) {
  let t: number | undefined
  const reset = () => {
    window.clearTimeout(t)
    t = window.setTimeout(() => logout(`Signed out after ${minutes} minutes of inactivity`), minutes * 60_000)
  }
  for (const ev of ['mousemove', 'keydown', 'click', 'touchstart', 'scroll']) window.addEventListener(ev, reset, { passive: true })
  reset()
  return () => window.clearTimeout(t)
}
