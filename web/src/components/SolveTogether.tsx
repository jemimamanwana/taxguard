import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronRight, X } from 'lucide-react'
import { useLang, type Lang } from '../lib/i18n'

// Figures come from eval/output/results.json (synthetic data with known ground truth).
// Sesotho: draft translations - native-speaker review needed before any pilot.

type Item = {
  id: string
  title: Record<Lang, string>
  head: Record<Lang, string>
  body: Record<Lang, string>
  stat: string
  statLabel: Record<Lang, string>
  link: { to: string; label: Record<Lang, string> }
  visual: (lang: Lang) => ReactNode
}

const tick = (ok: boolean) => ok
  ? <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-fast text-white"><Check size={12} strokeWidth={3} /></span>
  : <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-audit text-white"><X size={12} strokeWidth={3} /></span>

function Stage({ tone, children }: { tone: string; children: ReactNode }) {
  return <div className={`relative flex h-72 items-center justify-center overflow-hidden rounded-t-[1.75rem] px-6 ${tone}`}>{children}</div>
}

const ITEMS: Item[] = [
  {
    id: 'fast',
    title: { en: 'Honest refunds wait too long', st: 'Litefo tse nepahetseng li nka nako e telele' },
    head: { en: 'Clear the clean claims first', st: 'Qala ka likopo tse hloekileng' },
    body: {
      en: 'Low-risk claims go straight to Fast-track, so officers spend their time where it matters and compliant businesses get their cash back sooner.',
      st: 'Likopo tse kotsi e tlase li ea ka ho toba Tseleng e potlakileng, kahoo liofisiri li sebelisa nako moo e hlokahalang teng ’me likhoebo tse latelang molao li fumana chelete ea tsona kapele.',
    },
    stat: '96%',
    statLabel: {
      en: 'of legitimate refunds with complete records are fast-tracked, against 66% when officers check the biggest claims first',
      st: 'ea litefo tse nepahetseng tse nang le litlaleho tse feletseng li ea tseleng e potlakileng, ha e bapisoa le 66% ha liofisiri li qala ka likopo tse kholo',
    },
    link: { to: '/queue', label: { en: 'See the refund queue', st: 'Bona likopo tsa tefo' } },
    visual: lang => (
      <Stage tone="bg-fast-soft">
        <div className="w-full max-w-xs rounded-2xl bg-white p-5 shadow-[0_20px_40px_-24px_rgb(19_138_75/0.6)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-muted num">#4182</div>
              <div className="font-bold">{lang === 'en' ? 'Textile exporter' : 'Moromeli oa masela kantle'}</div>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-fast-soft px-2.5 py-0.5 text-xs font-bold text-fast">{lang === 'en' ? 'Fast-track' : 'Tsela e potlakileng'}</span>
          </div>
          <div className="mt-2 font-display text-2xl font-semibold num">M 48 200</div>
          <ol className="mt-4 space-y-2.5 text-sm">
            {(lang === 'en'
              ? ['Claim submitted', 'All 14 invoices matched', 'Exports confirmed by customs', 'Sent for payment']
              : ['Kopo e rometsoe', 'Li-invoice tsohle tse 14 li lumellane', 'Thepa e romeletsoeng kantle e netefalitsoe', 'E romeletsoe tefong']
            ).map(s => <li key={s} className="flex items-center gap-2.5">{tick(true)}{s}</li>)}
          </ol>
        </div>
      </Stage>
    ),
  },
  {
    id: 'invoices',
    title: { en: 'Invoices that don’t add up', st: 'Li-invoice tse sa lumellaneng' },
    head: { en: 'Read the invoice, then check it against the supplier', st: 'Bala invoice, ebe u e bapisa le morekisi' },
    body: {
      en: 'Officers snap or upload an invoice. TaxGuard reads it, checks the VAT sums, and confirms the supplier actually declared the sale. Altered copies of old invoices are caught too.',
      st: 'Liofisiri li nka foto kapa li kenya invoice. TaxGuard ea e bala, e hlahloba lipalo tsa VAT, ’me e netefatsa hore morekisi o phatlalalitse thekiso eo. Likopi tse fetotsoeng tsa li-invoice tsa khale le tsona lia tšoaroa.',
    },
    stat: '571 / 571',
    statLabel: {
      en: 'invoices from phantom suppliers caught, plus all 295 duplicates, including 22 altered copies',
      st: 'li-invoice tsa barekisi ba seng teng li tšoariloe, hammoho le likopi tsohle tse 295, ho kenyeletsa tse 22 tse fetotsoeng',
    },
    link: { to: '/scan', label: { en: 'Try scanning an invoice', st: 'Leka ho skena invoice' } },
    visual: lang => (
      <Stage tone="bg-brand-soft">
        <div className="flex w-full max-w-md items-center gap-4">
          <div className="w-40 shrink-0 -rotate-3 rounded-md bg-white p-3.5 text-[10px] leading-relaxed shadow-[0_20px_40px_-20px_rgb(0_32_159/0.5)]">
            <div className="font-display text-sm font-semibold">Tax invoice</div>
            <div className="text-muted">{lang === 'en' ? 'Supplier (name hidden)' : 'Morekisi (lebitso le patiloe)'}</div>
            <div className="mt-2 border-t border-line pt-2">
              <div className="flex justify-between"><span>Net</span><span className="num">M 271 870</span></div>
              <div className="flex justify-between"><span>VAT 15%</span><span className="num">M 40 780</span></div>
              <div className="mt-1 flex justify-between border-t border-line pt-1 font-bold"><span>Total</span><span className="num">M 312 650</span></div>
            </div>
            <div className="mt-3 h-1.5 w-2/3 rounded bg-line" /><div className="mt-1 h-1.5 w-1/2 rounded bg-line" />
          </div>
          <ul className="min-w-0 space-y-2.5 text-sm">
            {(lang === 'en'
              ? [[true, 'VAT is 15% of net'], [true, 'Supplier is VAT-registered'], [false, 'Supplier never declared this sale'], [false, 'Matches an invoice from March']]
              : [[true, 'VAT ke 15% ea chelete ntle le lekhetho'], [true, 'Morekisi o ngolisitsoe VAT'], [false, 'Morekisi ha a ka a phatlalatsa thekiso ena'], [false, 'E tšoana le invoice ea Hlakubele']]
            ).map(([ok, s]) => <li key={s as string} className="flex items-start gap-2.5 rounded-xl bg-white/80 px-3 py-2">{tick(ok as boolean)}<span>{s}</span></li>)}
          </ul>
        </div>
      </Stage>
    ),
  },
  {
    id: 'groups',
    title: { en: 'Profits moved out through group companies', st: 'Phaello e ntšetsoang kantle ka likhamphani tsa sehlopha' },
    head: { en: 'See the whole group on one map', st: 'Bona sehlopha sohle ’mapeng o le mong' },
    body: {
      en: 'Multinationals can shift profit with fees and loans between their own companies. TaxGuard draws the group, sizes each intra-group charge against turnover, and points out companies in low-tax countries.',
      st: 'Likhamphani tsa machaba li ka fetisetsa phaello ka litefiso le likalimo pakeng tsa likhamphani tsa tsona. TaxGuard e taka sehlopha, e bapisa tefiso e ’ngoe le e ’ngoe le thekiso, ’me e supa likhamphani tse linaheng tse lekhetho le tlase.',
    },
    stat: '17.7%',
    statLabel: {
      en: 'of one demo company’s turnover paid as fees to a low-tax sister company, after six years of losses',
      st: 'ea thekiso ea khamphani e ’ngoe ea mohlala e lefuoa e le litefiso ho khamphani ea khaitseli e lekhetho le tlase, kamora lilemo tse tšeletseng tsa tahlehelo',
    },
    link: { to: '/groups', label: { en: 'Explore group structures', st: 'Hlahloba sebopeho sa lihlopha' } },
    visual: lang => {
      const L = lang === 'en'
        ? { parent: 'Group parent', ls: 'Lesotho company', lsSub: '6 years of losses', sis: 'Sister company', sisSub: 'Low-tax country', fee: 'Fees: 17.7% of turnover', loan: 'Loan' }
        : { parent: 'Khamphani e ka sehloohong', ls: 'Khamphani ea Lesotho', lsSub: 'Lilemo tse 6 tsa tahlehelo', sis: 'Khamphani ea khaitseli', sisSub: 'Naha e lekhetho le tlase', fee: 'Litefiso: 17.7% ea thekiso', loan: 'Kalimo' }
      return (
        <Stage tone="bg-paper">
          <svg viewBox="0 0 420 240" className="h-full w-full max-w-md" role="img" aria-label={`${L.ls} → ${L.sis}: ${L.fee}`}>
            <defs>
              <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#b3261e" /></marker>
            </defs>
            <path d="M210 62 L110 140" stroke="#c4cdd8" strokeWidth="2" />
            <path d="M210 62 L310 140" stroke="#c4cdd8" strokeWidth="2" />
            <path d="M150 168 C 200 205, 230 205, 266 172" stroke="#b3261e" strokeWidth="3" fill="none" markerEnd="url(#arr)" />
            <text x="208" y="222" textAnchor="middle" fontSize="12" fontWeight="700" fill="#b3261e">{L.fee}</text>
            <rect x="140" y="22" width="140" height="40" rx="20" fill="#fff" stroke="#c4cdd8" />
            <text x="210" y="47" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0f1b2d">{L.parent}</text>
            <rect x="30" y="128" width="160" height="50" rx="14" fill="#00209f" />
            <text x="110" y="149" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">{L.ls}</text>
            <text x="110" y="167" textAnchor="middle" fontSize="11" fill="#c9d3ff">{L.lsSub}</text>
            <rect x="230" y="128" width="160" height="50" rx="14" fill="#fff" stroke="#b3261e" strokeWidth="2" />
            <text x="310" y="149" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0f1b2d">{L.sis}</text>
            <text x="310" y="167" textAnchor="middle" fontSize="11" fill="#b3261e">{L.sisSub}</text>
          </svg>
        </Stage>
      )
    },
  },
  {
    id: 'explain',
    title: { en: 'Flags nobody can explain', st: 'Litlhokomeliso tse sa hlalosoang' },
    head: { en: 'Every point on the score has a reason', st: 'Ntlha e ’ngoe le e ’ngoe e na le lebaka' },
    body: {
      en: 'No black box. Each risk score is the sum of named checks, each written in plain language with the evidence attached, so an officer can agree, disagree, or ask for a document.',
      st: 'Ha ho lekunutu. Lintlha tsa kotsi ke kakaretso ea litlhahlobo tse nang le mabitso, e ’ngoe le e ’ngoe e ngotsoe ka puo e bonolo le bopaki, kahoo ofisiri e ka lumela, ea hana, kapa ea kopa tokomane.',
    },
    stat: '100%',
    statLabel: { en: 'of flags come with a plain-language reason and the evidence behind it', st: 'ea litlhokomeliso li tla le lebaka le hlakileng le bopaki ba lona' },
    link: { to: '/queue', label: { en: 'Open a case', st: 'Bula nyeoe' } },
    visual: lang => {
      const rows: [string, string, number][] = lang === 'en'
        ? [['R03', 'Supplier did not declare the sale', 25], ['R04', 'Same invoice claimed twice', 20], ['R07', 'Refund far above its usual size', 8], ['R01', 'Claims a refund almost every month', 5]]
        : [['R03', 'Morekisi ha a ka a phatlalatsa thekiso', 25], ['R04', 'Invoice e le ’ngoe e kopiloe habeli', 20], ['R07', 'Tefo e kholo haholo ho feta kamehla', 8], ['R01', 'O kopa tefo hoo e batlang e le khoeli le khoeli', 5]]
      return (
        <Stage tone="bg-audit-soft">
          <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-[0_20px_40px_-24px_rgb(179_38_30/0.55)]">
            <ul className="divide-y divide-line text-sm">
              {rows.map(([c, t, p]) => (
                <li key={c} className="flex items-center gap-3 py-2">
                  <span className="rounded-md bg-paper px-1.5 py-0.5 text-[11px] font-bold text-muted num">{c}</span>
                  <span className="flex-1">{t}</span>
                  <span className="font-bold text-audit num">+{p}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex items-center justify-between rounded-xl bg-audit px-3 py-2 text-white">
              <span className="text-sm font-bold">{lang === 'en' ? 'Risk score' : 'Lintlha tsa kotsi'}</span>
              <span className="font-display text-xl font-semibold num">58 · {lang === 'en' ? 'Audit' : 'Tlhahlobo e tebileng'}</span>
            </div>
          </div>
        </Stage>
      )
    },
  },
  {
    id: 'evidence',
    title: { en: 'Is it better than what we do today?', st: 'Na e molemo ho feta seo re se etsang kajeno?' },
    head: { en: 'Tested against the obvious alternative', st: 'E lekiloe khahlanong le mokhoa o tloaelehileng' },
    body: {
      en: 'We compared TaxGuard with simply checking the biggest claims, flagging the same number of claims each way. Most of what TaxGuard flags is truly abusive. Most of what the biggest-claims rule flags is not.',
      st: 'Re bapisitse TaxGuard le ho hlahloba likopo tse kholo feela, ho tšoauoa palo e tšoanang ea likopo ka mekhoa ka bobeli. Boholo ba seo TaxGuard e se tšoaeang ke tlhekefetso ea ’nete. Boholo ba seo molao oa likopo tse kholo o se tšoaeang hase eona.',
    },
    stat: '93% vs 38%',
    statLabel: { en: 'of flagged claims were truly abusive: TaxGuard against checking the biggest claims', st: 'ea likopo tse tšoailoeng e ne e le tlhekefetso ea ’nete: TaxGuard khahlanong le ho hlahloba likopo tse kholo' },
    link: { to: '/evaluation', label: { en: 'See the full evaluation', st: 'Bona tekolo eohle' } },
    visual: lang => {
      const bars: [string, number, number, string][] = lang === 'en'
        ? [['TaxGuard', 93, 94, 'bg-brand'], ['Check the biggest claims', 38, 39, 'bg-[#9aa7b8]']]
        : [['TaxGuard', 93, 94, 'bg-brand'], ['Hlahloba likopo tse kholo', 38, 39, 'bg-[#9aa7b8]']]
      return (
        <Stage tone="bg-brand-soft">
          <div className="w-full max-w-sm space-y-5">
            {bars.map(([name, p, r, c]) => (
              <div key={name}>
                <div className="flex justify-between text-sm font-bold"><span>{name}</span><span className="num">{p}%</span></div>
                <div className="mt-1.5 h-4 overflow-hidden rounded-full bg-white"><div className={`h-full rounded-full ${c}`} style={{ width: `${p}%` }} /></div>
                <div className="mt-1 text-xs text-muted">{lang === 'en' ? `Finds ${r}% of all abusive claims` : `E fumana ${r}% ea likopo tsohle tsa tlhekefetso`}</div>
              </div>
            ))}
          </div>
        </Stage>
      )
    },
  },
  {
    id: 'sesotho',
    title: { en: 'Taxpayers who would rather use Sesotho', st: 'Balefi ba khethang ho sebelisa Sesotho' },
    head: { en: 'File and follow a claim in your own language', st: 'Romela le ho latela kopo ka puo ea hao' },
    body: {
      en: 'The taxpayer portal works in English and Sesotho. Businesses can submit a claim, photograph their invoices on a phone, and see exactly which document an officer has asked for.',
      st: 'Sebaka sa balefi ba lekhetho se sebetsa ka Senyesemane le Sesotho. Likhoebo li ka romela kopo, tsa nka lifoto tsa li-invoice ka fono, ’me tsa bona hantle hore na ofisiri e kopile tokomane efe.',
    },
    stat: '2',
    statLabel: { en: 'languages across the landing page, sign-in and taxpayer portal, switchable at any time', st: 'lipuo leqepheng la pele, ho kena le sebakeng sa balefi, li ka fetoloa neng kapa neng' },
    link: { to: '/login', label: { en: 'Sign in as a taxpayer', st: 'Kena joalo ka molefi oa lekhetho' } },
    visual: () => (
      <Stage tone="bg-fast-soft">
        <div lang="st" className="h-[19rem] w-48 translate-y-10 rounded-[2rem] border-[6px] border-ink bg-white p-3 shadow-[0_24px_48px_-24px_rgb(15_27_45/0.6)]">
          <div className="mx-auto h-1.5 w-12 rounded-full bg-line" />
          <div className="mt-3 flex justify-end">
            <div className="inline-flex rounded-full p-0.5 text-[9px] ring-1 ring-line">
              <span className="px-1.5 py-0.5 text-muted">English</span><span className="rounded-full bg-brand px-1.5 py-0.5 text-white">Sesotho</span>
            </div>
          </div>
          <div className="mt-2 font-display text-sm font-semibold leading-tight">Litefo tsa ka tsa VAT</div>
          <div className="mt-2 rounded-xl border border-line p-2 text-[10px]">
            <div className="text-muted">Nako ea lekhetho 2026-10</div>
            <div className="font-bold num">Tefo: M 48 200</div>
            <div className="mt-1 font-bold text-fast">E amohetsoe</div>
          </div>
          <div className="mt-2 rounded-xl border border-review bg-review-soft p-2 text-[10px]">
            <div className="font-bold">Litokomane tse hlokahalang</div>
            <div>Invoice ea thepa ea polokelo</div>
          </div>
          <div className="mt-2 rounded-lg bg-brand py-1.5 text-center text-[10px] font-bold text-white">Kenya lifoto tsa li-invoice</div>
        </div>
      </Stage>
    ),
  },
]

const T = {
  en: { h2: 'What can we solve together?', sub: 'Pick a challenge to see how TaxGuard handles it.', note: 'Figures from testing on synthetic data with known answers. Real-world results will differ.' },
  st: { h2: 'Re ka rarolla eng hammoho?', sub: 'Khetha bothata ho bona kamoo TaxGuard e sebetsanang le bona kateng.', note: 'Lipalo li tsoa litekong ka lintlha tsa boiqapelo tseo likarabo tsa tsona li tsejoang. Liphetho tsa ’nete li tla fapana.' },
}

function Panel({ item, lang }: { item: Item; lang: Lang }) {
  return (
    <div key={item.id + lang} className="solve-in overflow-hidden rounded-[1.75rem] bg-white ring-1 ring-line">
      {item.visual(lang)}
      <div className="p-6 sm:p-8">
        <h3 className="text-2xl font-semibold tracking-tight sm:text-[1.7rem]">{item.head[lang]}</h3>
        <p className="mt-3 max-w-[60ch] leading-relaxed text-muted">{item.body[lang]}</p>
        <div className="mt-6 flex flex-col gap-1 border-l-[3px] border-leaf pl-4 sm:flex-row sm:items-baseline sm:gap-4">
          <span className="shrink-0 font-display text-3xl font-semibold tracking-tight text-ink num">{item.stat}</span>
          <span className="text-sm leading-snug text-muted">{item.statLabel[lang]}</span>
        </div>
        <Link to={item.link.to} className="mt-7 inline-flex items-center gap-1 rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-dark">
          {item.link.label[lang]}<ChevronRight size={16} aria-hidden />
        </Link>
      </div>
    </div>
  )
}

export default function SolveTogether() {
  const { lang } = useLang()
  const t = T[lang]
  // ?solve=<id> opens a specific challenge - handy for demo links
  const [active, setActive] = useState(() => {
    const q = new URLSearchParams(window.location.search).get('solve')
    return Math.max(0, ITEMS.findIndex(i => i.id === q))
  })
  const item = ITEMS[active]

  return (
    <section id="solve" className="scroll-mt-20 bg-paper">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <h2 className="text-4xl font-semibold tracking-[-0.025em] sm:text-5xl lg:text-6xl">{t.h2}</h2>
        <p className="mt-4 max-w-xl text-lg text-muted">{t.sub}</p>

        <div className="mt-12 grid items-start gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
          <ul className="border-t border-line">
            {ITEMS.map((it, i) => {
              const on = i === active
              return (
                <li key={it.id} className="border-b border-line">
                  <button type="button" aria-expanded={on} aria-controls="solve-panel" onClick={() => setActive(i)}
                    className={`group relative flex w-full items-center justify-between gap-4 py-5 pl-5 pr-2 text-left transition-colors ${on ? 'text-ink' : 'text-muted hover:text-ink'}`}>
                    <span aria-hidden className={`absolute inset-y-3 left-0 w-[3px] rounded-full transition-colors ${on ? 'bg-brand' : 'bg-transparent group-hover:bg-line'}`} />
                    <span className={`font-display text-xl leading-snug tracking-tight sm:text-[1.4rem] ${on ? 'font-semibold' : 'font-medium'}`}>{it.title[lang]}</span>
                    <ChevronRight size={20} aria-hidden className={`shrink-0 transition-transform ${on ? 'translate-x-0 text-brand lg:opacity-100' : '-translate-x-1 opacity-40'} ${on ? 'max-lg:rotate-90' : ''}`} />
                  </button>
                  {on && <div className="pb-6 lg:hidden"><Panel item={it} lang={lang} /></div>}
                </li>
              )
            })}
          </ul>
          <div id="solve-panel" className="hidden lg:sticky lg:top-24 lg:block" aria-live="polite">
            <Panel item={item} lang={lang} />
          </div>
        </div>
        <p className="mt-10 text-sm text-muted">{t.note}</p>
      </div>
    </section>
  )
}
