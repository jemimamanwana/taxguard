import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { ShieldCheck } from 'lucide-react'
import { api } from '../lib/api'
import { Btn, ErrorBox, Spinner } from './ui'

/** Enrol an authenticator app (Google Authenticator, Microsoft Authenticator, Authy...). */
export default function MfaSetup({ bearer, onDone }: { bearer?: string; onDone: (r: any) => void }) {
  const [data, setData] = useState<{ secret: string; otpauth_uri: string } | null>(null)
  const [qr, setQr] = useState<string>('')
  const [code, setCode] = useState('')
  const [err, setErr] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api('/auth/mfa/setup', { method: 'POST', bearer }).then(async d => {
      setData(d)
      setQr(await QRCode.toDataURL(d.otpauth_uri, { margin: 1, width: 200 }))
    }).catch(setErr)
  }, [bearer])

  async function enable() {
    setBusy(true); setErr(null)
    try { onDone(await api('/auth/mfa/enable', { method: 'POST', bearer, json: { code } })) } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  if (!data) return err ? <ErrorBox error={err} /> : <Spinner label="Preparing 2-step login…" />
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 text-sm"><ShieldCheck size={18} className="text-fast shrink-0 mt-0.5" />
        <span>Scan this code with an authenticator app on your phone, then type the 6-digit code it shows.</span></div>
      <div className="flex flex-wrap items-center gap-4">
        {qr && <img src={qr} alt="QR code for authenticator app" className="w-40 h-40 rounded-lg ring-1 ring-line bg-white" />}
        <div className="text-xs text-muted">Can't scan? Enter this key manually:
          <div className="font-mono text-sm text-ink mt-1 break-all select-all">{data.secret.match(/.{1,4}/g)?.join(' ')}</div>
        </div>
      </div>
      <form onSubmit={e => { e.preventDefault(); enable() }} className="flex gap-2">
        <input aria-label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
          onChange={e => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456"
          className="w-32 rounded-lg border border-line px-3 py-2 text-center font-mono tracking-widest" />
        <Btn type="submit" disabled={busy || code.length !== 6}>Turn on 2-step login</Btn>
      </form>
      <ErrorBox error={err} />
    </div>
  )
}
