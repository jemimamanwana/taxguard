import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronDown, Menu, Search, X } from 'lucide-react'
import { useLang, useT, type Lang } from '../../lib/i18n'
import { Logo } from '../../App'
import { SERVICES, type ServiceKey } from '../../pages/portal/services'

export type NavItem = { label: Record<Lang, string>; to: string }
export type NavGroup = { label: Record<Lang, string>; items: NavItem[] }

const T = {
  en: { faq: 'FAQ', news: 'News', contact: 'Contact Us', login: 'Login', open: 'My account', search: 'Search', searchPh: 'Search services…', noHits: 'No matches', menu: 'Menu', close: 'Close menu' },
  st: { faq: 'Lipotso', news: 'Litaba', contact: 'Ikopanye le rona', login: 'Kena', open: 'Akhaonte ea ka', search: 'Batla', searchPh: 'Batla litšebeletso…', noHits: 'Ha ho letho', menu: 'Lethathamo', close: 'Koala lethathamo' },
}

/** Public site navigation: dropdown groups, service search, text links and language switch. */
export default function SiteNav({ groups, serviceHref, loginHref, signedIn }: {
  groups: NavGroup[]; serviceHref: (k: ServiceKey) => string; loginHref: string; signedIn: boolean
}) {
  const t = useT(T)
  const { lang, setLang } = useLang()
  const [openGroup, setOpenGroup] = useState<number | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const navRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const click = (e: MouseEvent) => { if (!navRef.current?.contains(e.target as Node)) { setOpenGroup(null); setSearchOpen(false) } }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpenGroup(null); setSearchOpen(false); setMobileOpen(false) } }
    document.addEventListener('mousedown', click); window.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', click); window.removeEventListener('keydown', key) }
  }, [])

  const links: [string, string][] = [['#faq', t.faq], ['#news', t.news], [serviceHref('enquiries'), t.contact]]
  const langBtn = (
    <button onClick={() => setLang(lang === 'en' ? 'st' : 'en')} aria-label={lang === 'en' ? 'Fetolela Sesotho' : 'Switch to English'}
      className="text-[13px] font-medium text-brand hover:underline">
      <span className={lang === 'en' ? 'font-bold' : 'opacity-70'}>EN</span>/<span className={lang === 'st' ? 'font-bold' : 'opacity-70'}>ST</span>
    </button>
  )

  return (
    <header ref={navRef} className="relative z-30 bg-white">
      <div className="mx-auto flex max-w-[1440px] items-center gap-4 px-4 py-3 lg:px-8">
        <Link to="/" aria-label="TaxGuard home" className="shrink-0"><Logo /></Link>

        <nav aria-label="Main" className="ml-4 hidden items-center gap-1 lg:flex">
          {groups.map((g, i) => (
            <div key={g.label.en} className="relative">
              <button aria-expanded={openGroup === i} onClick={() => { setSearchOpen(false); setOpenGroup(openGroup === i ? null : i) }}
                className="flex items-center gap-1 rounded px-3 py-2 text-[15px] text-ink hover:text-brand">
                {g.label[lang]}<ChevronDown size={15} className={`transition-transform ${openGroup === i ? 'rotate-180' : ''}`} aria-hidden />
              </button>
              {openGroup === i && (
                <ul className="absolute left-0 top-full mt-1 w-64 rounded-md border border-line bg-white py-1 shadow-lg">
                  {g.items.map(it => (
                    <li key={it.to + it.label.en}>
                      {it.to.startsWith('#')
                        ? <a href={it.to} onClick={() => setOpenGroup(null)} className="block px-4 py-2 text-sm hover:bg-paper hover:text-brand">{it.label[lang]}</a>
                        : <Link to={it.to} className="block px-4 py-2 text-sm hover:bg-paper hover:text-brand">{it.label[lang]}</Link>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-4">
          <div className="relative">
            <button aria-label={t.search} aria-expanded={searchOpen} onClick={() => { setOpenGroup(null); setSearchOpen(s => !s) }} className="rounded p-1.5 text-ink hover:text-brand">
              <Search size={20} strokeWidth={1.75} />
            </button>
            {searchOpen && <ServiceSearch serviceHref={serviceHref} placeholder={t.searchPh} noHits={t.noHits} onDone={() => setSearchOpen(false)} />}
          </div>
          <div className="hidden items-center gap-4 lg:flex">
            {links.map(([href, label]) => href.startsWith('#')
              ? <a key={label} href={href} className="text-[13px] font-medium text-brand hover:underline">{label}</a>
              : <Link key={label} to={href} className="text-[13px] font-medium text-brand hover:underline">{label}</Link>)}
            <Link to={loginHref} className="text-[13px] font-medium text-brand hover:underline">{signedIn ? t.open : t.login}</Link>
            {langBtn}
          </div>
          <button className="rounded p-1.5 lg:hidden" aria-label={t.menu} aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu size={24} /></button>
        </div>
      </div>

      {/* mobile menu */}
      <div className={`fixed inset-0 z-40 bg-ink/40 transition-opacity lg:hidden ${mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={() => setMobileOpen(false)} />
      <nav aria-label="Mobile" inert={!mobileOpen}
        className={`fixed right-0 top-0 z-50 h-full w-[85%] max-w-sm overflow-y-auto bg-white transition-transform lg:hidden ${mobileOpen ? 'translate-x-0 shadow-2xl' : 'translate-x-full'}`}>
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          {langBtn}
          <button onClick={() => setMobileOpen(false)} aria-label={t.close} className="rounded p-1 hover:bg-paper"><X size={22} /></button>
        </div>
        {groups.map(g => (
          <details key={g.label.en} className="group border-b border-line">
            <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3 font-medium">
              {g.label[lang]}<ChevronDown size={16} className="transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <ul className="pb-2">
              {g.items.map(it => (
                <li key={it.to + it.label.en}>
                  {it.to.startsWith('#')
                    ? <a href={it.to} onClick={() => setMobileOpen(false)} className="block px-8 py-2 text-sm text-muted hover:text-brand">{it.label[lang]}</a>
                    : <Link to={it.to} className="block px-8 py-2 text-sm text-muted hover:text-brand">{it.label[lang]}</Link>}
                </li>
              ))}
            </ul>
          </details>
        ))}
        <div className="flex flex-col gap-3 px-5 py-4">
          {links.map(([href, label]) => href.startsWith('#')
            ? <a key={label} href={href} onClick={() => setMobileOpen(false)} className="font-medium text-brand">{label}</a>
            : <Link key={label} to={href} className="font-medium text-brand">{label}</Link>)}
          <Link to={loginHref} className="font-medium text-brand">{signedIn ? t.open : t.login}</Link>
        </div>
      </nav>
    </header>
  )
}

function ServiceSearch({ serviceHref, placeholder, noHits, onDone }: { serviceHref: (k: ServiceKey) => string; placeholder: string; noHits: string; onDone: () => void }) {
  const { lang } = useLang()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const hits = SERVICES.filter(s => `${s.label.en} ${s.label.st} ${s.blurb.en} ${s.blurb.st}`.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div className="absolute right-0 top-full z-40 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-md border border-line bg-white p-2 shadow-lg">
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder}
        onKeyDown={e => { if (e.key === 'Enter' && hits[0]) { nav(serviceHref(hits[0].key)); onDone() } }}
        className="w-full rounded border border-line px-3 py-2 text-sm outline-none focus:border-brand" />
      <ul className="mt-1 max-h-72 overflow-y-auto">
        {hits.length === 0 ? <li className="px-3 py-2 text-sm text-muted">{noHits}</li> : hits.map(s => (
          <li key={s.key}>
            <Link to={serviceHref(s.key)} onClick={onDone} className="flex items-center gap-2 rounded px-3 py-2 text-sm hover:bg-paper">
              <s.icon size={16} strokeWidth={1.5} className="text-brand" aria-hidden />{s.label[lang]}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
