import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ChevronLeft, LogOut } from 'lucide-react'
import { Suspense } from 'react'
import { LangToggle, useLang, useT } from '../lib/i18n'
import { api, logout, session } from '../lib/api'
import { Spinner, useAsync } from '../components/ui'
import { Logo, useSessionGuard } from '../App'
import { SERVICES } from './portal/services'

const T = {
  en: { signout: 'Sign out', home: 'All services', tin: 'TIN', footer: 'Prototype on synthetic data · no money moves · RSL Taxathon 2026' },
  st: { signout: 'Tsoa', home: 'Litšebeletso tsohle', tin: 'TIN', footer: 'Mohlala o sebelisang lintlha tsa boiqapelo · ha ho chelete e tsamaeang · RSL Taxathon 2026' },
}

export type PortalOverview = {
  taxpayer: { tin: string; name: string; sector: string; town: string }
  last_return: { period: string; net_vat: number; filed_on: string } | null
  open_requests: number; answered_requests: number; payments: number; einvoices: number; returns_due: number; returns_overdue: number
}

/** Taxpayer portal shell: RSL-style TIN pill + name bar, service tabs, and the page for the current service. */
export default function Portal() {
  const user = session.user()
  const t = useT(T)
  const { lang } = useLang()
  const { pathname } = useLocation()
  useSessionGuard()
  const ov = useAsync<PortalOverview | null>(() => (user?.role === 'taxpayer' ? api('/portal/overview') : Promise.resolve(null)), [pathname])
  if (!user) return <Navigate to="/login" replace />
  if (user.role !== 'taxpayer') return <Navigate to="/queue" replace />
  const onHome = pathname === '/portal' || pathname === '/portal/'

  return (
    <div className="min-h-full flex flex-col bg-paper">
      <header className="bg-white">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link to="/portal" aria-label="Portal home"><Logo /></Link>
          <div className="flex items-center gap-3 text-sm">
            <LangToggle />
            <button onClick={() => logout()} className="text-muted hover:text-ink flex items-center gap-1"><LogOut size={14} /><span className="hidden sm:inline">{t.signout}</span></button>
          </div>
        </div>
        <div aria-hidden className="flex h-1"><span className="flex-1 bg-flag-blue" /><span className="flex-1 bg-white" /><span className="flex-1 bg-leaf" /></div>
      </header>

      {/* identity strip, as on the RSL e-filing portal */}
      <div className="bg-gradient-to-r from-[#0b1430] via-[#00177a] to-brand text-white">
        <div className="max-w-5xl mx-auto px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {ov.data && <>
            <span className="rounded-full bg-white text-brand px-3 py-0.5 text-xs font-bold num">{t.tin} {ov.data.taxpayer.tin}</span>
            <span className="font-semibold uppercase tracking-wide text-sm">{ov.data.taxpayer.name}</span>
          </>}
        </div>
      </div>

      {!onHome && (
        <nav aria-label="Services" className="bg-white border-b border-line overflow-x-auto">
          <div className="max-w-5xl mx-auto px-2 flex gap-1 whitespace-nowrap">
            <Link to="/portal" className="flex items-center gap-1 px-2 py-2.5 text-sm text-muted hover:text-ink"><ChevronLeft size={15} />{t.home}</Link>
            {SERVICES.map(s => (
              <NavLink key={s.key} to={`/portal/${s.key}`}
                className={({ isActive }) => `px-3 py-2.5 text-sm border-b-2 ${isActive ? 'border-brand text-brand font-semibold' : 'border-transparent text-ink hover:text-brand'}`}>
                {s.label[lang]}
              </NavLink>
            ))}
          </div>
        </nav>
      )}

      <main className="flex-1 w-full max-w-5xl mx-auto p-4 space-y-4">
        <Suspense fallback={<Spinner />}><Outlet context={ov} /></Suspense>
      </main>
      <footer className="text-center text-[11px] text-muted py-4 px-4">{t.footer}</footer>
    </div>
  )
}
