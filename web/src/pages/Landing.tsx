import { Link } from 'react-router-dom'
import { FileCheck2, Fingerprint, KeyRound, ScrollText } from 'lucide-react'
import { session } from '../lib/api'
import { LangToggle, useLang, useT } from '../lib/i18n'
import { Logo } from '../App'
import SolveTogether from '../components/SolveTogether'

type Lane = 'fast' | 'review' | 'audit'

// Synthetic example claims for the hero board - not real taxpayers.
const SLIPS: { id: number; name: string; amount: string; score: number; lane: Lane; reason: { en: string; st: string } }[] = [
  { id: 4182, name: 'Maluti Garments (Pty) Ltd', amount: 'M 48 200', score: 6, lane: 'fast',
    reason: { en: 'Exports match customs records', st: 'Thepa e romeletsoeng kantle e lumellana le litlaleho tsa meeli' } },
  { id: 4190, name: 'Senqu Freight Ltd', amount: 'M 1 204 000', score: 27, lane: 'review',
    reason: { en: 'Refund is 3× its usual size', st: 'Tefo e kholo ka makhetlo a 3 ho feta kamehla' } },
  { id: 4177, name: 'Katse Supplies Co.', amount: 'M 312 650', score: 58, lane: 'audit',
    reason: { en: 'Supplier never declared these sales', st: 'Morekisi ha a ka a phatlalatsa thekiso ena' } },
  { id: 4185, name: 'Mohale Agro Co-op', amount: 'M 22 900', score: 3, lane: 'fast',
    reason: { en: 'Clean filing record for 4 years', st: 'Tlaleho e hloekileng ea ho faela ka lilemo tse 4' } },
  { id: 4193, name: 'Qiloane Hardware', amount: 'M 86 400', score: 19, lane: 'review',
    reason: { en: 'Two invoices have no photo', st: 'Li-invoice tse peli ha li na foto' } },
  { id: 4171, name: 'Orange Ridge Holdings', amount: 'M 2 870 000', score: 71, lane: 'audit',
    reason: { en: 'Same invoice claimed twice', st: 'Invoice e le ’ngoe e kopiloe habeli' } },
]

const T = {
  en: {
    signIn: 'Sign in', open: 'Open TaxGuard',
    nav: [['#solve', 'What we solve'], ['#how', 'How it works'], ['#trust', 'Trust']],
    h1: 'Pay honest VAT refunds faster. Stop abusive ones with evidence.',
    lede: 'TaxGuard reads every refund claim, checks it against invoices and supplier declarations, and sorts it into one of three lanes — with the reasons written in plain language.',
    ctaOfficer: 'Sign in as an officer', ctaTaxpayer: 'I’m a taxpayer',
    boardCaption: 'Example claims, sorted by risk',
    lanes: { fast: 'Fast-track', review: 'Officer review', audit: 'Audit' } as Record<Lane, string>,
    score: 'Risk score',
    flowTitle: 'How a claim moves',
    steps: [
      ['Submit', 'The taxpayer files a refund claim and adds photos of their invoices.'],
      ['Check', 'Invoices are read and matched against what suppliers declared.'],
      ['Explain', 'Each claim gets a risk score and the reasons behind it.'],
      ['Decide', 'An officer makes the call. Every action is logged.'],
    ],
    trustTitle: 'The system recommends. Officers decide.',
    trustText: 'TaxGuard never approves or rejects a refund on its own. It gives officers the evidence and keeps a record of who decided what.',
    trust: [
      'Every flag shows its reason and the evidence behind it',
      '2-step login for every officer account',
      'Taxpayer data encrypted at rest',
      'An audit log that cannot be quietly edited',
    ],
    foot1: 'Built for the Revenue Services Lesotho Taxathon, November 2026.',
    foot2: 'Prototype running on synthetic data only.',
  },
  st: {
    signIn: 'Kena', open: 'Bula TaxGuard',
    nav: [['#solve', 'Seo re se rarollang'], ['#how', 'Kamoo e sebetsang'], ['#trust', 'Tšepo']],
    h1: 'Lefa litefo tsa VAT tse nepahetseng kapele. Thibela tse sa nepahalang ka bopaki.',
    lede: 'TaxGuard e bala kopo e ’ngoe le e ’ngoe ea tefo, e e bapisa le li-invoice le seo barekisi ba se phatlalalitseng, ebe e e beha tseleng e ’ngoe ho tse tharo — ka mabaka a ngotsoeng ka puo e bonolo.',
    ctaOfficer: 'Kena joalo ka ofisiri', ctaTaxpayer: 'Ke molefi oa lekhetho',
    boardCaption: 'Mehlala ea likopo, li hlophisitsoe ho ea ka kotsi',
    lanes: { fast: 'Tsela e potlakileng', review: 'Tlhahlobo ea ofisiri', audit: 'Tlhahlobo e tebileng' } as Record<Lane, string>,
    score: 'Lintlha tsa kotsi',
    flowTitle: 'Kamoo kopo e tsamaeang kateng',
    steps: [
      ['Romela', 'Molefi oa lekhetho o romela kopo ea tefo ’me o kenya lifoto tsa li-invoice.'],
      ['Hlahloba', 'Li-invoice lia baloa ’me li bapisoa le seo barekisi ba se phatlalalitseng.'],
      ['Hlalosa', 'Kopo e ’ngoe le e ’ngoe e fumana lintlha tsa kotsi le mabaka a tsona.'],
      ['Etsa qeto', 'Ofisiri e etsa qeto. Ketso e ’ngoe le e ’ngoe ea ngoloa.'],
    ],
    trustTitle: 'Sistimi e etsa tlhahiso. Liofisiri li etsa qeto.',
    trustText: 'TaxGuard ha e amohele kapa ho hana tefo e le ’ngoe. E fa liofisiri bopaki ’me e boloka tlaleho ea hore na ke mang ea entseng qeto efe.',
    trust: [
      'Tlhokomeliso e ’ngoe le e ’ngoe e bontša lebaka la eona le bopaki',
      'Ho kena ka mehato e ’meli bakeng sa ofisiri e ’ngoe le e ’ngoe',
      'Lintlha tsa balefi ba lekhetho li notletsoe',
      'Tlaleho ea liketso e ke keng ea fetoloa ka sekhukhu',
    ],
    foot1: 'E hahetsoe Taxathon ea Revenue Services Lesotho, Pulungoana 2026.',
    foot2: 'Ke mohlala o sebelisang lintlha tsa boiqapelo feela.',
  },
}

const LANE_STYLE: Record<Lane, { rail: string; text: string; soft: string }> = {
  fast: { rail: 'bg-fast', text: 'text-fast', soft: 'bg-fast-soft' },
  review: { rail: 'bg-review', text: 'text-review', soft: 'bg-review-soft' },
  audit: { rail: 'bg-audit', text: 'text-audit', soft: 'bg-audit-soft' },
}
const TRUST_ICONS = [FileCheck2, KeyRound, Fingerprint, ScrollText]

function Board({ t, lang }: { t: typeof T.en; lang: 'en' | 'st' }) {
  return (
    <figure className="relative">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {(['fast', 'review', 'audit'] as Lane[]).map(l => (
          <div key={l} className="min-w-0">
            <div className="flex items-center gap-1.5 pb-2">
              <span className={`h-2 w-2 shrink-0 rounded-full ${LANE_STYLE[l].rail}`} />
              <span className={`truncate text-xs font-bold sm:text-sm ${LANE_STYLE[l].text}`}>{t.lanes[l]}</span>
            </div>
            <div className={`space-y-2 rounded-2xl ${LANE_STYLE[l].soft} p-1.5 sm:p-2`}>
              {SLIPS.filter(s => s.lane === l).map((s, i) => (
                <article key={s.id} className="slip rounded-xl bg-white p-2.5 shadow-[0_1px_0_var(--color-line),0_8px_24px_-12px_rgb(0_32_159/0.35)] sm:p-3"
                  style={{ animationDelay: `${250 + i * 420 + ['fast', 'review', 'audit'].indexOf(l) * 140}ms` }}>
                  <div className="text-[11px] text-muted num">#{s.id}</div>
                  <div className="mt-0.5 text-[13px] font-bold leading-snug sm:text-sm">{s.name}</div>
                  <div className="mt-1 font-display text-base font-semibold num sm:text-lg">{s.amount}</div>
                  <div className="mt-2 flex items-center gap-1.5" aria-label={`${t.score} ${s.score}`}>
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-line">
                      <div className={`h-full ${LANE_STYLE[l].rail}`} style={{ width: `${s.score}%` }} />
                    </div>
                    <span className="text-[11px] text-muted num">{s.score}</span>
                  </div>
                  <p className={`mt-2 border-l-2 pl-2 text-xs leading-snug ${l === 'fast' ? 'border-fast' : l === 'review' ? 'border-review' : 'border-audit'}`}>
                    {s.reason[lang]}
                  </p>
                </article>
              ))}
            </div>
          </div>
        ))}
      </div>
      <figcaption className="mt-3 text-sm text-muted">{t.boardCaption}</figcaption>
    </figure>
  )
}

export default function Landing() {
  const t = useT(T)
  const { lang } = useLang()
  const user = session.user()
  const home = user ? (user.role === 'taxpayer' ? '/portal' : '/queue') : '/login'

  return (
    <div className="landing min-h-full bg-white">
      <div aria-hidden className="flex h-1.5">
        <span className="flex-1 bg-brand" /><span className="flex-1 bg-white" /><span className="flex-1 bg-leaf" />
      </div>

      <header className="sticky top-0 z-30 border-b border-line/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link to="/" aria-label="TaxGuard"><Logo /></Link>
          <nav className="hidden items-center gap-7 text-[15px] lg:flex">
            {t.nav.map(([href, label]) => <a key={href} href={href} className="text-muted hover:text-ink">{label}</a>)}
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <LangToggle />
            <Link to={home} className="hidden rounded-full bg-brand px-4 py-1.5 text-sm font-bold text-white hover:bg-brand-dark sm:inline-flex">
              {user ? t.open : t.signIn}
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-24 pt-12 sm:px-6 md:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pb-28">
          <div>
            <h1 className={`break-words hyphens-auto font-display font-semibold leading-[1.04] tracking-[-0.035em] text-ink ${lang === 'st' ? 'text-[2.3rem] sm:text-5xl lg:text-[3.25rem]' : 'text-[2.6rem] sm:text-6xl lg:text-[4.1rem]'}`}>
              {t.h1}
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-muted">{t.lede}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={home} className="inline-flex items-center rounded-full bg-brand px-6 py-3 font-bold text-white hover:bg-brand-dark">
                {user ? t.open : t.ctaOfficer}
              </Link>
              {!user && (
                <Link to="/login" className="inline-flex items-center rounded-full px-6 py-3 font-bold text-ink ring-1 ring-line hover:bg-paper">
                  {t.ctaTaxpayer}
                </Link>
              )}
            </div>
          </div>
          <Board t={t} lang={lang} />
        </section>

        <SolveTogether />

        <section id="how" className="scroll-mt-20 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
            <h2 className="text-4xl font-semibold tracking-[-0.025em] sm:text-5xl">{t.flowTitle}</h2>
            <ol className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {t.steps.map(([head, body], i) => (
                <li key={head} className="relative">
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-brand font-display font-bold text-white num">{i + 1}</span>
                    {i < 3 && <span aria-hidden className="hidden h-px flex-1 bg-brand/25 lg:block" />}
                  </div>
                  <h3 className="mt-5 text-xl font-semibold">{head}</h3>
                  <p className="mt-1.5 max-w-[30ch] leading-relaxed text-muted">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="trust" className="scroll-mt-20 bg-brand text-white">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:py-24">
            <div>
              <h2 className="text-4xl font-semibold leading-[1.08] tracking-[-0.025em] sm:text-5xl">{t.trustTitle}</h2>
              <p className="mt-4 max-w-[46ch] text-lg leading-relaxed text-white/80">{t.trustText}</p>
            </div>
            <ul className="grid gap-5 self-center">
              {t.trust.map((x, i) => {
                const Icon = TRUST_ICONS[i]
                return (
                  <li key={i} className="flex items-start gap-3 text-lg">
                    <Icon size={22} className="mt-0.5 shrink-0 text-[#7fe0ab]" aria-hidden />{x}
                  </li>
                )
              })}
            </ul>
          </div>
        </section>
      </main>

      <footer className="bg-white">
        <div aria-hidden className="flex h-1"><span className="flex-1 bg-brand" /><span className="flex-1 bg-white" /><span className="flex-1 bg-leaf" /></div>
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-end sm:justify-between sm:px-6">
          <div>
            <Logo />
            <p className="mt-4 text-sm text-muted">{t.foot1}</p>
            <p className="text-sm text-muted">{t.foot2}</p>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {t.nav.map(([href, label]) => <a key={href} href={href} className="text-muted hover:text-ink">{label}</a>)}
            <Link to={home} className="font-bold text-brand hover:underline">{user ? t.open : t.signIn}</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
