import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom'
import { BarChart3, FlaskConical, Inbox, LogOut, MessagesSquare, Network, ScanLine, Settings, ShieldCheck, Menu } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, logout, session, startIdleTimer, type User } from './lib/api'
import MfaSetup from './components/MfaSetup'
import { ROLE_LABEL } from './lib/format'
import { lazy, Suspense } from 'react'
import Login from './pages/Login'
import Queue from './pages/Queue'
import Landing from './pages/Landing'
import { Modal, Spinner } from './components/ui'
import OfflineBar from './components/OfflineBar'
import { LangToggle, useT } from './lib/i18n'
const CaseView = lazy(() => import('./pages/CaseView'))
const Graph = lazy(() => import('./pages/Graph'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const ScanInvoice = lazy(() => import('./pages/ScanInvoice'))
const Evaluation = lazy(() => import('./pages/Evaluation'))
const Admin = lazy(() => import('./pages/Admin'))
const Portal = lazy(() => import('./pages/Portal'))
const PortalHome = lazy(() => import('./pages/portal/Home'))
const PortalReturns = lazy(() => import('./pages/portal/Returns'))
const PortalVatReturn = lazy(() => import('./pages/portal/VatReturn'))
const PortalOtherReturn = lazy(() => import('./pages/portal/OtherReturn'))
const PortalAccount = lazy(() => import('./pages/portal/Account'))
const PortalClearance = lazy(() => import('./pages/portal/Clearance'))
const PortalProfile = lazy(() => import('./pages/portal/Profile'))
const PortalPayments = lazy(() => import('./pages/portal/Payments'))
const PortalRequests = lazy(() => import('./pages/portal/Requests'))
const PortalForms = lazy(() => import('./pages/portal/Forms'))
const PortalTools = lazy(() => import('./pages/portal/Tools'))
const PortalEInvoicing = lazy(() => import('./pages/portal/EInvoicing'))
const TaxpayerRequests = lazy(() => import('./pages/TaxpayerRequests'))

const NAV = [
  { to: '/queue', key: 'queue', icon: Inbox, roles: ['refund_auditor', 'special_sectors', 'risk_analyst', 'admin'] },
  { to: '/dashboard', key: 'dashboard', icon: BarChart3, roles: ['refund_auditor', 'special_sectors', 'risk_analyst', 'admin'] },
  { to: '/groups', key: 'groups', icon: Network, roles: ['special_sectors', 'risk_analyst', 'admin', 'refund_auditor'] },
  { to: '/requests', key: 'requests', icon: MessagesSquare, roles: ['refund_auditor', 'special_sectors', 'risk_analyst', 'admin'] },
  { to: '/scan', key: 'scan', icon: ScanLine, roles: ['refund_auditor', 'special_sectors', 'risk_analyst', 'admin'] },
  { to: '/evaluation', key: 'evaluation', icon: FlaskConical, roles: ['refund_auditor', 'special_sectors', 'risk_analyst', 'admin'] },
  { to: '/admin', key: 'admin', icon: Settings, roles: ['admin', 'risk_analyst'] },
] as const

// Sesotho: draft translations - native-speaker review needed before any pilot.
const SHELL_T = {
  en: {
    nav: { queue: 'Refund queue', dashboard: 'Dashboard', groups: 'Group explorer', requests: 'Taxpayer requests', scan: 'Scan invoice', evaluation: 'Evidence & evaluation', admin: 'Rules & audit log' },
    mfaOn: '2-step login on', mfaOff: 'Turn on 2-step login', mfaTitle: 'Set up 2-step login', signOut: 'Sign out', menu: 'Menu',
    note: 'Prototype on synthetic data. The system recommends; officers decide.',
  },
  st: {
    nav: { queue: 'Likopo tsa tefo', dashboard: 'Kakaretso', groups: 'Lihlopha tsa likhamphani', requests: 'Likopo tsa balefi', scan: 'Skena invoice', evaluation: 'Bopaki le tekolo', admin: 'Melao le tlaleho ea liketso' },
    mfaOn: 'Ho kena ka mehato e ’meli ho butsoe', mfaOff: 'Bula ho kena ka mehato e ’meli', mfaTitle: 'Lokisa ho kena ka mehato e ’meli', signOut: 'Tsoa', menu: 'Lethathamo',
    note: 'Mohlala o sebelisang lintlha tsa boiqapelo. Sistimi e etsa tlhahiso; liofisiri li etsa qeto.',
  },
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="8" fill={light ? '#ffffff' : '#00209f'} />
        <circle cx="15" cy="14.5" r="6.8" fill="none" stroke={light ? '#00209f' : '#fff'} strokeWidth="3" />
        <path d="M20 19.5l5.5 5.5" stroke="#00b35c" strokeWidth="3.6" strokeLinecap="round" />
      </svg>
      <div className="leading-tight">
        <div className={`font-semibold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>TaxGuard</div>
        <div className={`text-[11px] ${light ? 'text-white/70' : 'text-muted'}`}>Tax risk analytics · RSL</div>
      </div>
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
  const t = useT(SHELL_T)
  if (!user) return <Navigate to="/login" replace />
  if (user.role === 'taxpayer') return <Navigate to="/portal" replace />
  const items = NAV.filter(n => (n.roles as readonly string[]).includes(user.role))
  return (
    <div className="min-h-full flex">
      <aside className={`no-print fixed inset-y-0 left-0 z-40 w-60 bg-white border-r border-line flex flex-col transition-transform md:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="px-4 py-4 border-b border-line"><Logo /></div>
        <nav className="flex-1 p-2 space-y-0.5">
          {items.map(n => (
            <NavLink key={n.to} to={n.to} onClick={() => setOpen(false)}
              className={({ isActive }) => `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm ${isActive ? 'bg-brand-soft text-brand font-semibold' : 'text-ink hover:bg-paper'}`}>
              <n.icon size={17} />{t.nav[n.key]}
            </NavLink>
          ))}
        </nav>
        <div className="p-3 border-t border-line">
          <div className="text-sm font-medium">{user.full_name}</div>
          <div className="text-xs text-muted flex items-center gap-1"><ShieldCheck size={12} />{ROLE_LABEL[user.role]}</div>
          {me && (
            <button onClick={() => !me.mfa_enabled && setMfaOpen(true)} className={`mt-1 text-[11px] flex items-center gap-1 ${me.mfa_enabled ? 'text-fast' : 'text-review hover:underline'}`}>
              <ShieldCheck size={12} />{me.mfa_enabled ? t.mfaOn : t.mfaOff}
            </button>
          )}
          <button onClick={() => logout()} className="mt-2 text-xs text-muted hover:text-ink flex items-center gap-1"><LogOut size={13} />{t.signOut}</button>
          <div className="mt-3"><LangToggle /></div>
        </div>
        <div className="px-3 pb-3 text-[10px] leading-snug text-muted">{t.note}</div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-ink/30 md:hidden" onClick={() => setOpen(false)} />}
      <Modal open={mfaOpen} onClose={() => setMfaOpen(false)} title={t.mfaTitle}>
        {mfaOpen && <MfaSetup onDone={r => { setMe(m => m && { ...m, ...r.user }); setMfaOpen(false) }} />}
      </Modal>
      <div className="flex-1 md:ml-60 min-w-0">
        <div className="no-print md:hidden sticky top-0 z-20 bg-white border-b border-line px-4 py-2 flex items-center gap-3">
          <button aria-label={t.menu} onClick={() => setOpen(true)} className="p-1.5 rounded hover:bg-paper"><Menu size={20} /></button>
          <Logo />
        </div>
        <main className="p-4 md:p-6 max-w-[1400px] mx-auto print-full"><Suspense fallback={<Spinner />}><Outlet /></Suspense></main>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/portal" element={<Suspense fallback={<Spinner />}><Portal /></Suspense>}>
          <Route index element={<PortalHome />} />
          <Route path="returns" element={<PortalReturns />} />
          <Route path="returns/:period" element={<PortalVatReturn />} />
          <Route path="returns/:tax/:period" element={<PortalOtherReturn />} />
          <Route path="account" element={<PortalAccount />} />
          <Route path="clearance" element={<PortalClearance />} />
          <Route path="profile" element={<PortalProfile />} />
          <Route path="payments" element={<PortalPayments />} />
          <Route path="enquiries" element={<PortalRequests key="enq" mode="enquiries" />} />
          <Route path="objections" element={<PortalRequests key="obj" mode="objections" />} />
          <Route path="forms" element={<PortalForms />} />
          <Route path="tools" element={<PortalTools />} />
          <Route path="einvoicing" element={<PortalEInvoicing />} />
          <Route path="*" element={<Navigate to="/portal" replace />} />
        </Route>
        <Route element={<Shell />}>
          <Route path="/queue" element={<Queue />} />
          <Route path="/claims/:id" element={<CaseView />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/groups" element={<Graph />} />
          <Route path="/groups/:gid" element={<Graph />} />
          <Route path="/requests" element={<TaxpayerRequests />} />
          <Route path="/scan" element={<ScanInvoice />} />
          <Route path="/evaluation" element={<Evaluation />} />
          <Route path="/admin" element={<Admin />} />
        </Route>
        <Route path="*" element={<Navigate to={session.user()?.role === 'taxpayer' ? '/portal' : '/queue'} replace />} />
      </Routes>
      <OfflineBar />
    </BrowserRouter>
  )
}
