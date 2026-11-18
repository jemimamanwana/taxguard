import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { clearOfflineData } from '../lib/offline'
import { LangToggle, useT } from '../lib/i18n'
import { Lock, ShieldCheck } from 'lucide-react'
import { api, session, type User } from '../lib/api'
import { ROLE_LABEL } from '../lib/format'
import { Btn, ErrorBox, useAsync } from '../components/ui'
import MfaSetup from '../components/MfaSetup'
import { Logo } from '../App'

// Sesotho: draft translations - native-speaker review needed before any pilot.
const T = {
  en: {
    h1: 'Pay legitimate VAT refunds faster. Catch abusive ones with evidence.',
    points: ['Every claim sorted into Fast-track, Officer review or Audit', 'Every flag explained in plain language, with the evidence behind it',
      'Invoices read from photos and matched with supplier declarations', 'Multinational group structures and intra-group charges made visible'],
    security: 'Encrypted sessions, 2-step login, every action logged. Synthetic data only.',
    signIn: 'Sign in', username: 'Username', password: 'Password', demo: 'Demo accounts (password: demo)',
    demoNote: 'Demo mode is on. Production uses random passwords and requires 2-step login for officers.',
    mfaTitle: '2-step verification', mfaSub: '{t.mfaSub}', code: '6-digit code', verify: 'Verify', back: 'Back',
    setupTitle: 'Set up 2-step login', setupSub: '{t.setupSub}', home: 'Back to home',
  },
  st: {
    h1: 'Lefa litefo tsa VAT tse nepahetseng kapele. Tšoara tse sa nepahalang ka bopaki.',
    points: ['Kopo e ’ngoe le e ’ngoe e behoa Tseleng e potlakileng, Tlhahlobong ea ofisiri kapa Tlhahlobong e tebileng',
      'Tlhokomeliso e ’ngoe le e ’ngoe e hlalosoa ka puo e bonolo, le bopaki ba eona',
      'Li-invoice li baloa ho tsoa lifotong ’me li bapisoa le seo barekisi ba se phatlalalitseng',
      'Sebopeho sa lihlopha tsa likhamphani tsa machaba se bonahala'],
    security: 'Likamano li notletsoe, ho kena ka mehato e ’meli, ketso e ’ngoe le e ’ngoe ea ngoloa. Lintlha tsa boiqapelo feela.',
    signIn: 'Kena', username: 'Lebitso la mosebelisi', password: 'Phasewete', demo: 'Liakhaonte tsa mohlala (phasewete: demo)',
    demoNote: 'Mokhoa oa mohlala o butsoe. Tšebetsong ea ’nete liphasewete lia iketsahalla ’me liofisiri li kena ka mehato e ’meli.',
    mfaTitle: 'Netefatso ea mehato e ’meli', mfaSub: 'Kenya khoutu ea linomoro tse 6 ho tsoa ho app ea hau ea netefatso.', code: 'Khoutu ea linomoro tse 6', verify: 'Netefatsa', back: 'Khutla',
    setupTitle: 'Lokisa ho kena ka mehato e ’meli', setupSub: 'Mosebetsi oa hau o hloka mohato oa bobeli ha u kena. Ho nka motsotso o le mong.', home: 'Khutlela qalong',
  },
}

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
  const t = useT(T)
  const cfg = useAsync<{ demo_mode: boolean }>(() => api('/auth/config'), [])
  const demo = useAsync<{ username: string; full_name: string; role: string }[]>(
    () => (cfg.data?.demo_mode ? api('/auth/demo-users') : Promise.resolve([])), [cfg.data?.demo_mode])

  function finish(r: { user: User }) {
    if (session.user()?.username !== r.user.username) clearOfflineData()
    session.set(r.user)
    // ?next= deep-links a taxpayer into a portal service; only internal /portal paths are honoured
    const next = params.get('next') || ''
    const portalNext = /^\/portal(\/[a-z-]+)?$/.test(next) ? next : '/portal'
    nav(r.user.role === 'taxpayer' ? portalNext : '/queue')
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
          <h1 className="text-4xl font-bold leading-tight tracking-tight max-w-md">{t.h1}</h1>
          <ul className="mt-6 space-y-2 text-white/85 max-w-md">
            {t.points.map(p => <li key={p}>• {p}</li>)}
          </ul>
        </div>
        <div className="text-xs text-white/60 flex items-center gap-1.5"><Lock size={12} />{t.security}</div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center justify-between gap-3">
            <Link to="/" className="text-sm text-muted hover:text-ink">{t.home}</Link>
            <LangToggle />
          </div>
          <div className="md:hidden mb-8"><Logo /></div>
          {params.get('reason') && step.kind === 'password' && <div className="mb-4 rounded-lg bg-review-soft text-review text-sm px-3 py-2">{params.get('reason')}</div>}

          {step.kind === 'password' && (
            <>
              <h2 className="text-xl font-semibold">{t.signIn}</h2>
              <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); login() }}>
                <input aria-label={t.username} autoComplete="username" className="w-full rounded-lg border border-line px-3 py-2" placeholder={t.username} value={username} onChange={e => setU(e.target.value)} />
                <input aria-label={t.password} autoComplete="current-password" type="password" className="w-full rounded-lg border border-line px-3 py-2" placeholder={t.password} value={password} onChange={e => setP(e.target.value)} />
                <ErrorBox error={err} />
                <Btn type="submit" disabled={busy || !username || !password} className="w-full">{t.signIn}</Btn>
              </form>
              {cfg.data?.demo_mode && (demo.data?.length ?? 0) > 0 && (
                <div className="mt-8">
                  <div className="text-sm font-semibold text-muted">{t.demo}</div>
                  <div className="mt-2 grid gap-1.5">
                    {demo.data!.map(u => (
                      <button key={u.username} onClick={() => login(u.username, 'demo')}
                        className="text-left rounded-lg border border-line bg-white hover:border-brand px-3 py-2 flex justify-between items-center">
                        <span className="text-sm font-medium">{u.full_name}</span>
                        <span className="text-xs text-muted">{ROLE_LABEL[u.role]}</span>
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted mt-2">{t.demoNote}</p>
                </div>
              )}
            </>
          )}

          {step.kind === 'mfa' && (
            <>
              <h2 className="text-xl font-semibold flex items-center gap-2"><ShieldCheck className="text-fast" />{t.mfaTitle}</h2>
              <p className="text-sm text-muted mt-1">{t.mfaSub}</p>
              <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); verify() }}>
                <input aria-label={t.code} autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                  onChange={e => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456"
                  className="w-full rounded-lg border border-line px-3 py-2 text-center text-xl font-mono tracking-[0.4em]" />
                <ErrorBox error={err} />
                <Btn type="submit" disabled={busy || code.length !== 6} className="w-full">{t.verify}</Btn>
                <button type="button" onClick={() => { setStep({ kind: 'password' }); setErr(null) }} className="text-xs text-muted w-full">{t.back}</button>
              </form>
            </>
          )}

          {step.kind === 'setup' && (
            <>
              <h2 className="text-xl font-semibold">{t.setupTitle}</h2>
              <p className="text-sm text-muted mt-1 mb-4">{t.setupSub}</p>
              <MfaSetup bearer={step.token} onDone={finish} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
