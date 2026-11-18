import { useCallback, useEffect, useState } from 'react'
import { CloudOff, RefreshCw, Trash2, UploadCloud, X } from 'lucide-react'
import { session } from '../lib/api'
import { useT } from '../lib/i18n'
import { flush, onOutboxChange, outbox, removeItem, type OutboxItem } from '../lib/offline'

// Sesotho: draft translations - native-speaker review needed.
const T = {
  en: {
    offline: 'You are offline.', offlineMore: 'You can keep working: pages you opened before are saved, and returns or requests you submit are kept on this device.',
    waiting: (n: number) => `${n} item${n === 1 ? '' : 's'} waiting to send`, sendNow: 'Send now', sending: 'Sending…',
    sent: (n: number) => `${n} item${n === 1 ? '' : 's'} sent to RSL.`, failed: 'RSL could not accept this:', remove: 'Remove', details: 'Details', hide: 'Hide',
    photos: 'Invoice photos need a connection because they are read on RSL’s server.',
  },
  st: {
    offline: 'Ha u hokahane le inthanete.', offlineMore: 'U ka tsoela pele: maqephe ao u a buletseng a bolokiloe, ’me lipoleloana kapa likopo tseo u li romelang li bolokoa sesebelisoa sena.',
    waiting: (n: number) => `Lintho tse ${n} li emetse ho romeloa`, sendNow: 'Romela joale', sending: 'Re romela…',
    sent: (n: number) => `Lintho tse ${n} li rometsoe ho RSL.`, failed: 'RSL ha e khone ho amohela sena:', remove: 'Tlosa', details: 'Lintlha', hide: 'Pata',
    photos: 'Lifoto tsa li-invoice li hloka inthanete hobane li baloa sebakeng sa RSL.',
  },
}

/** Connection status and offline outbox, shown at the bottom of every signed-in page when relevant. */
export default function OfflineBar() {
  const t = useT(T)
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [items, setItems] = useState<OutboxItem[]>([])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const user = session.user()?.username ?? null

  const refresh = useCallback(() => { outbox(user).then(setItems) }, [user])
  const send = useCallback(async () => {
    setBusy(true)
    const r = await flush(user)
    setBusy(false)
    if (r.sent) setNote(t.sent(r.sent))
    refresh()
  }, [user, refresh, t])

  useEffect(() => {
    refresh()
    const off = onOutboxChange(refresh)
    const goOnline = () => { setOnline(true); send() }
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    if (navigator.onLine) send()
    return () => { off(); window.removeEventListener('online', goOnline); window.removeEventListener('offline', goOffline) }
  }, [refresh, send])

  useEffect(() => { if (note) { const id = setTimeout(() => setNote(''), 5000); return () => clearTimeout(id) } }, [note])

  if (!user || (online && items.length === 0 && !note)) return null
  const waiting = items.filter(i => i.status === 'waiting')
  const failed = items.filter(i => i.status === 'failed')

  return (
    <div className="no-print fixed inset-x-0 bottom-0 z-40 px-3 pb-3 pointer-events-none">
      <div role="status" aria-live="polite" className="pointer-events-auto mx-auto max-w-3xl overflow-hidden rounded-xl bg-ink text-white shadow-2xl">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
          {!online ? <CloudOff size={17} className="shrink-0 text-[#ffd27a]" aria-hidden /> : <UploadCloud size={17} className="shrink-0 text-[#7fe0ab]" aria-hidden />}
          <span className="font-semibold">{!online ? t.offline : note || (items.length ? t.waiting(waiting.length) : '')}</span>
          {!online && <span className="text-white/75">{t.offlineMore}</span>}
          {items.length > 0 && (
            <span className="ml-auto flex items-center gap-2">
              {!online && <span className="text-white/75">{t.waiting(waiting.length)}</span>}
              {online && waiting.length > 0 && (
                <button onClick={send} disabled={busy} className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-bold text-ink disabled:opacity-60">
                  <RefreshCw size={13} className={busy ? 'animate-spin' : ''} />{busy ? t.sending : t.sendNow}
                </button>
              )}
              <button onClick={() => setOpen(o => !o)} className="text-xs underline">{open ? t.hide : t.details}</button>
            </span>
          )}
          {online && note && !items.length && <button aria-label={t.hide} onClick={() => setNote('')} className="ml-auto"><X size={16} /></button>}
        </div>
        {open && items.length > 0 && (
          <ul className="max-h-56 overflow-y-auto border-t border-white/15 text-sm">
            {[...failed, ...waiting].map(i => (
              <li key={i.id} className="flex items-start gap-3 border-b border-white/10 px-4 py-2 last:border-0">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{i.label}</div>
                  <div className="text-xs text-white/60">{new Date(i.created).toLocaleString()}</div>
                  {i.status === 'failed' && <div className="mt-0.5 text-xs text-[#ffb4a8]">{t.failed} {i.error}</div>}
                </div>
                {i.status === 'failed' && <button onClick={() => removeItem(i.id)} className="inline-flex items-center gap-1 text-xs text-white/80 hover:text-white"><Trash2 size={13} />{t.remove}</button>}
              </li>
            ))}
          </ul>
        )}
        {!online && <p className="border-t border-white/10 px-4 py-1.5 text-[11px] text-white/60">{t.photos}</p>}
      </div>
    </div>
  )
}
