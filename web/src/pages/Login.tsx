import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Lock, ShieldCheck } from 'lucide-react'
import { api, session, type User } from '../lib/api'
import { ROLE_LABEL } from '../lib/format'
import { Btn, ErrorBox, useAsync } from '../components/ui'
import MfaSetup from '../components/MfaSetup'
import { Logo } from '../App'

type Step = { kind: 'password' } | { kind: 'mfa'; token: string } | { kind: 'setup'; token: string }

export default function Login() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [username, setU] = useState('')
  const [password, setP] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<Step>({ kind: 'password' })
  const [err, setErr] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const cfg = useAsync<{ demo_mode: boolean }>(() => api('/auth/config'), [])
  const demo = useAsync<{ username: string; full_name: string; role: string }[]>(
    () => (cfg.data?.demo_mode ? api('/auth/demo-users') : Promise.resolve([])), [cfg.data?.demo_mode])

  function finish(r: { user: User }) {
    session.set(r.user)
    nav(r.user.role === 'taxpayer' ? '/portal' : '/queue')
  }

  async function login(u = username, p = password) {
    setBusy(true); setErr(null)
    try {
      const r = await api<any>('/auth/login', { method: 'POST', json: { username: u, password: p } })
      setP('')
      if (r.status === 'ok') finish(r)
      else if (r.status === 'mfa_required') setStep({ kind: 'mfa', token: r.pending_token })
      else if (r.status === 'mfa_setup_required') setStep({ kind: 'setup', token: r.pending_token })
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  async function verify() {
    if (step.kind !== 'mfa') return
    setBusy(true); setErr(null)
    try { finish(await api('/auth/mfa/verify', { method: 'POST', bearer: step.token, json: { code } })) }
    catch (e) { setErr(e); setCode('') } finally { setBusy(false) }
  }

  return (
    <div className="min-h-full grid md:grid-cols-2">
      <div className="hidden md:flex flex-col justify-between bg-brand text-white p-10">
        <Logo light />
        <div>
          <h1 className="text-3xl font-semibold leading-tight max-w-md tracking-tight">Pay legitimate VAT refunds faster. Catch abusive ones with evidence.</h1>
          <dl className="mt-10 space-y-5 max-w-sm">
            {[
              ['#6fd39c', 'Fast-track', 'Legitimate refunds, cleared for quick payment.'],
              ['#f2c46b', 'Officer review', 'One or two specific items for an officer to check.'],
              ['#ff8f8f', 'Audit', 'An evidence pack, ready for Special Sectors.'],
            ].map(([c, t, d]) => (
              <div key={t} className="flex gap-4">
                <span className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c }} />
                <div><dt className="font-semibold">{t}</dt><dd className="text-sm text-white/70 mt-0.5">{d}</dd></div>
              </div>
            ))}
          </dl>
        </div>
        <div className="text-xs text-white/60 flex items-center gap-1.5"><Lock size={12} />Encrypted sessions and 2-step login. Synthetic data only.</div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="md:hidden mb-8"><Logo /></div>
          {params.get('reason') && step.kind === 'password' && <div className="mb-4 rounded-lg bg-review-soft text-review text-sm px-3 py-2">{params.get('reason')}</div>}

          {step.kind === 'password' && (
            <>
              <h2 className="text-xl font-semibold">Sign in</h2>
              <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); login() }}>
                <input aria-label="Username" autoComplete="username" className="w-full rounded-lg border border-line px-3 py-2" placeholder="Username" value={username} onChange={e => setU(e.target.value)} />
                <input aria-label="Password" autoComplete="current-password" type="password" className="w-full rounded-lg border border-line px-3 py-2" placeholder="Password" value={password} onChange={e => setP(e.target.value)} />
                <ErrorBox error={err} />
                <Btn type="submit" disabled={busy || !username || !password} className="w-full">Sign in</Btn>
              </form>
              {cfg.data?.demo_mode && (demo.data?.length ?? 0) > 0 && (
                <div className="mt-8">
                  <div className="text-sm font-semibold">Demo accounts</div><p className="text-xs text-muted mt-0.5">Password: demo</p>
                  <div className="mt-2 grid gap-1.5">
                    {demo.data!.map(u => (
                      <button key={u.username} onClick={() => login(u.username, 'demo')}
                        className="text-left rounded-lg border border-line bg-white hover:border-brand px-3 py-2 flex justify-between items-center">
                        <span className="text-sm font-medium">{u.full_name}</span>
                        <span className="text-xs text-muted">{ROLE_LABEL[u.role]}</span>
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted mt-2">Demo mode is on. Production mode uses random passwords and requires 2-step login for officers.</p>
                </div>
              )}
            </>
          )}

          {step.kind === 'mfa' && (
            <>
              <h2 className="text-xl font-semibold flex items-center gap-2"><ShieldCheck className="text-fast" />2-step verification</h2>
              <p className="text-sm text-muted mt-1">Enter the 6-digit code from your authenticator app.</p>
              <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); verify() }}>
                <input aria-label="6-digit code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                  onChange={e => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456"
                  className="w-full rounded-lg border border-line px-3 py-2 text-center text-xl font-mono tracking-[0.4em]" />
                <ErrorBox error={err} />
                <Btn type="submit" disabled={busy || code.length !== 6} className="w-full">Verify</Btn>
                <button type="button" onClick={() => { setStep({ kind: 'password' }); setErr(null) }} className="text-xs text-muted w-full">Back</button>
              </form>
            </>
          )}

          {step.kind === 'setup' && (
            <>
              <h2 className="text-xl font-semibold">Set up 2-step login</h2>
              <p className="text-sm text-muted mt-1 mb-4">Your role requires a second step when signing in. This takes one minute.</p>
              <MfaSetup bearer={step.token} onDone={finish} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
