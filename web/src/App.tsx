import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom'
import { BarChart3, FlaskConical, Inbox, LogOut, Network, ScanLine, Settings, ShieldCheck, Menu } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, logout, session, startIdleTimer, type User } from './lib/api'
import MfaSetup from './components/MfaSetup'
import { ROLE_LABEL } from './lib/format'
import { lazy, Suspense } from 'react'
import Login from './pages/Login'
import Queue from './pages/Queue'
import { Modal, Spinner } from './components/ui'
const CaseView = lazy(() => import('./pages/CaseView'))
const Graph = lazy(() => import('./pages/Graph'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const ScanInvoice = lazy(() => import('./pages/ScanInvoice'))
const Evaluation = lazy(() => import('./pages/Evaluation'))
const Admin = lazy(() => import('./pages/Admin'))
const Portal = lazy(() => import('./pages/Portal'))

const NAV = [
  { to: '/queue', label: 'Refund queue', icon: Inbox, roles: ['refund_auditor', 'special_sectors', 'risk_analyst', 'admin'] },
  { to: '/dashboard', label: 'Dashboard', icon: BarChart3, roles: ['refund_auditor', 'special_sectors', 'risk_analyst', 'admin'] },
  { to: '/groups', label: 'Group explorer', icon: Network, roles: ['special_sectors', 'risk_analyst', 'admin', 'refund_auditor'] },
  { to: '/scan', label: 'Scan invoice', icon: ScanLine, roles: ['refund_auditor', 'special_sectors', 'risk_analyst', 'admin'] },
  { to: '/evaluation', label: 'Evidence & evaluation', icon: FlaskConical, roles: ['refund_auditor', 'special_sectors', 'risk_analyst', 'admin'] },
  { to: '/admin', label: 'Rules & audit log', icon: Settings, roles: ['admin', 'risk_analyst'] },
]

/** Mark: a mokorotlo (Basotho hat) - conical crown with its woven knot - in Lesotho blue and green. */
export function LogoMark({ light = false, size = 28 }: { light?: boolean; size?: number }) {
  const fg = light ? '#ffffff' : '#0a2a8c'
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <path d="M16 3.5 L27.5 24.5 Q16 29.5 4.5 24.5 Z" fill={fg} />
      <path d="M8.2 18.6 Q16 21.6 23.8 18.6" stroke={light ? '#0a2a8c' : '#ffffff'} strokeWidth="1.6" fill="none" opacity="0.9" />
      <path d="M10.6 14 Q16 16 21.4 14" stroke={light ? '#0a2a8c' : '#ffffff'} strokeWidth="1.4" fill="none" opacity="0.7" />
      <circle cx="16" cy="4.2" r="2.6" fill="#0f8a4f" />
    </svg>
  )
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark light={light} />
      <span className={`text-lg font-semibold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>TaxGuard</span>
    </div>
  )
}

export function useSessionGuard() {
  // confirm the server-side session is still valid and start the idle auto-logout
  const [me, setMe] = useState<(User & { idle_minutes: number }) | null>(null)
  useEffect(() => {
    if (!session.user()) return
    let stop: (() => void) | undefined
    api('/auth/me').then(m => { setMe(m); session.set(m); stop = startIdleTimer(m.idle_minutes) }).catch(() => {})
    return () => stop?.()
  }, [])
  return [me, setMe] as const
}

function Shell() {
  const user = session.user()
  const [open, setOpen] = useState(false)
  const [mfaOpen, setMfaOpen] = useState(false)
  const [me, setMe] = useSessionGuard()
  if (!user) return <Navigate to="/login" replace />
  if (user.role === 'taxpayer') return <Navigate to="/portal" replace />
  const items = NAV.filter(n => n.roles.includes(user.role))
  return (
    <div className="min-h-full flex">
      <aside className={`no-print fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-line flex flex-col transition-transform md:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="px-6 pt-6 pb-8"><Logo /></div>
        <nav className="flex-1 px-3 space-y-1" aria-label="Main">
          {items.map(n => (
            <NavLink key={n.to} to={n.to} onClick={() => setOpen(false)}
              className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${isActive ? 'bg-brand-soft text-brand font-semibold' : 'text-muted hover:text-ink hover:bg-paper'}`}>
              <n.icon size={18} strokeWidth={1.8} />{n.label}
            </NavLink>
          ))}
        </nav>
        <div className="px-6 py-5">
          <div className="text-sm font-semibold">{user.full_name}</div>
          <div className="text-xs text-muted mt-0.5">{ROLE_LABEL[user.role]}</div>
          {me && (
            <button onClick={() => !me.mfa_enabled && setMfaOpen(true)} className={`mt-3 text-xs flex items-center gap-1.5 ${me.mfa_enabled ? 'text-fast cursor-default' : 'text-review hover:underline'}`}>
              <ShieldCheck size={14} />{me.mfa_enabled ? '2-step login is on' : 'Turn on 2-step login'}
            </button>
          )}
          <button onClick={() => logout()} className="mt-2 text-xs text-muted hover:text-ink flex items-center gap-1.5"><LogOut size={14} />Sign out</button>
          <p className="mt-5 text-[11px] leading-relaxed text-faint">Synthetic data. TaxGuard recommends; officers decide.</p>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-ink/30 md:hidden" onClick={() => setOpen(false)} />}
      <Modal open={mfaOpen} onClose={() => setMfaOpen(false)} title="Set up 2-step login">
        {mfaOpen && <MfaSetup onDone={r => { setMe(m => m && { ...m, ...r.user }); setMfaOpen(false) }} />}
      </Modal>
      <div className="flex-1 md:ml-64 min-w-0">
        <div className="no-print md:hidden sticky top-0 z-20 bg-white border-b border-line px-4 py-2 flex items-center gap-3">
          <button aria-label="Menu" onClick={() => setOpen(true)} className="p-1.5 rounded hover:bg-paper"><Menu size={20} /></button>
          <Logo />
        </div>
        <main className="px-4 py-6 md:px-10 md:py-10 max-w-[1280px] mx-auto print-full"><Suspense fallback={<Spinner />}><Outlet /></Suspense></main>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/portal" element={<Suspense fallback={<Spinner />}><Portal /></Suspense>} />
        <Route element={<Shell />}>
          <Route path="/queue" element={<Queue />} />
          <Route path="/claims/:id" element={<CaseView />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/groups" element={<Graph />} />
          <Route path="/groups/:gid" element={<Graph />} />
          <Route path="/scan" element={<ScanInvoice />} />
          <Route path="/evaluation" element={<Evaluation />} />
          <Route path="/admin" element={<Admin />} />
        </Route>
        <Route path="*" element={<Navigate to={session.user()?.role === 'taxpayer' ? '/portal' : '/queue'} replace />} />
      </Routes>
    </BrowserRouter>
  )
}
