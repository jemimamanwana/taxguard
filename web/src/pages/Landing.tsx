import { Link } from 'react-router-dom'
import { ChevronRight, FileCheck2, Fingerprint, KeyRound, ScrollText } from 'lucide-react'
import { session } from '../lib/api'
import { useLang, useT, type Lang } from '../lib/i18n'
import { Logo } from '../App'
import SolveTogether from '../components/SolveTogether'
import SiteNav, { type NavGroup } from '../components/landing/SiteNav'
import DeadlinesTab from '../components/landing/Deadlines'
import ServiceCarousel from '../components/landing/ServiceCarousel'
import { SERVICES, type ServiceKey } from './portal/services'

type Lane = 'fast' | 'review' | 'audit'

// Anonymised example claims for the officer board. This page is public, so no taxpayer is named:
// each slip shows only a generic business type (Sesotho: draft translations).
const SLIPS: { name: Record<Lang, string>; score: number; lane: Lane; reason: { en: string; st: string } }[] = [
  { name: { en: 'Textile exporter', st: 'Moromeli oa masela kantle' }, score: 6, lane: 'fast',
    reason: { en: 'Exports match customs records', st: 'Thepa e romeletsoeng kantle e lumellana le litlaleho tsa meeli' } },
  { name: { en: 'Freight company', st: 'Khamphani ea lipalangoang' }, score: 27, lane: 'review',
    reason: { en: 'Refund is 3× its usual size', st: 'Tefo e kholo ka makhetlo a 3 ho feta kamehla' } },
  { name: { en: 'Wholesale supplier', st: 'Morekisi oa thepa e ngata' }, score: 58, lane: 'audit',
    reason: { en: 'Supplier never declared these sales', st: 'Morekisi ha a ka a phatlalatsa thekiso ena' } },
  { name: { en: 'Farming co-operative', st: 'Mokhatlo oa lihoai' }, score: 3, lane: 'fast',
    reason: { en: 'Clean filing record for 4 years', st: 'Tlaleho e hloekileng ea ho faela ka lilemo tse 4' } },
  { name: { en: 'Hardware retailer', st: 'Lebenkele la lisebelisoa' }, score: 19, lane: 'review',
    reason: { en: 'Two invoices have no photo', st: 'Li-invoice tse peli ha li na foto' } },
  { name: { en: 'Holding company', st: 'Khamphani e ts’oereng tse ling' }, score: 71, lane: 'audit',
    reason: { en: 'Same invoice claimed twice', st: 'Invoice e le ’ngoe e kopiloe habeli' } },
]

// Card copy for the seven taxpayer services. Sesotho: draft translations - native-speaker review needed.
const CARD_TEXT: Record<ServiceKey, Record<Lang, string>> = {
  payments: {
    en: 'Pay VAT, PAYE, income tax and other taxes online by bank transfer, M-Pesa, EcoCash or card. You get a payment reference straight away to quote on your transfer.',
    st: 'Lefa VAT, PAYE, lekhetho la chelete le makhetho a mang inthaneteng ka banka, M-Pesa, EcoCash kapa karete. U fumana nomoro ea tefo hang-hang.',
  },
  returns: {
    en: 'File your VAT, PAYE, withholding tax and income tax returns online, just like the RSL e-filing portal. VAT refunds go straight to an officer with your invoice photos.',
    st: 'Faela poleloana ea VAT ’me u kope tefo ha VAT eo u e lefileng e feta eo u e bokeletseng. Kenya lifoto tsa li-invoice ’me u latele kopo ea hau.',
  },
  enquiries: {
    en: 'Ask us a question or tell us when something has gone wrong. You get a reference number straight away, and our reply appears in your account.',
    st: 'Re botse potso kapa u re bolelle ha ho na le se fosahetseng. U fumana nomoro hang-hang, ’me karabo ea rona e hlaha akhaonteng ea hau.',
  },
  forms: {
    en: 'Step-by-step guides for filing, paying, refunds, objections and registering for VAT. Read them online or download a copy to keep.',
    st: 'Litaelo tsa mohato ka mohato tsa ho faela, ho lefa, litefo, likhanyetso le ho ngolisetsa VAT. Li bale inthaneteng kapa u jarolle kopi.',
  },
  tools: {
    en: 'Work out the VAT on a price, find the due date for any tax period, and estimate what paying late could cost you before it happens.',
    st: 'Bala VAT theko, fumana letsatsi la ho lefa bakeng sa nako efe kapa efe, ’me u hakanye seo tefo e liehileng e ka u jang sona.',
  },
  objections: {
    en: 'Think a decision on your refund claim is wrong? Lodge an objection and explain why. If you still disagree with the outcome, you can appeal.',
    st: 'U nahana hore qeto ka kopo ea hau e fosahetse? Kenya khanyetso ’me u hlalose hobaneng. Haeba u ntse u sa lumellane, u ka ipiletsa.',
  },
  einvoicing: {
    en: 'Create e-invoices through Lekuka. We work out the VAT and totals, and add a code your buyer can use to check the invoice is genuine.',
    st: 'Etsa li-invoice tsa elektroniki ka Lekuka. Re bala VAT le kakaretso, ’me re kenya khoutu eo moreki a ka e sebelisang ho netefatsa invoice.',
  },
  account: {
    en: 'See what you owe or are owed for VAT, PAYE, withholding tax and income tax, with a full account statement and a Pay now button.',
    st: 'Bona seo u se kolotang kapa seo u se kolotoang bakeng sa VAT, PAYE, lekhetho le khaotsoang le lekhetho la chelete, le tlaleho e feletseng ea akhaonte.',
  },
  clearance: {
    en: 'Need a tax clearance certificate for a tender or a licence? We check your returns and balances and issue it straight away when you are up to date.',
    st: 'U hloka setifikeiti sa tumello ea lekhetho bakeng sa thendara kapa laesense? Re hlahloba lipoleloana le lichelete tsa hau ’me re se fana hang ha u le maemong.',
  },
  profile: {
    en: 'Check your registration details and ask us to update your address, contact details or the bank account your refunds are paid into.',
    st: 'Hlahloba lintlha tsa ngoliso ea hau ’me u re kope ho nchafatsa aterese, lintlha tsa ho ikopanya kapa akhaonte ea banka e lefelloang litefo.',
  },
}

const T = {
  en: {
    heroA: 'How can we help you', heroB: 'with your taxes today?', learn: 'Learn more',
    groups: { individuals: 'Individuals', businesses: 'Businesses', customs: 'Customs', about: 'About Us' },
    customsPay: 'Pay customs duties', customsGuides: 'Customs guides', customsAsk: 'Ask about customs',
    aboutSolve: 'What TaxGuard solves', aboutHow: 'How a claim moves', aboutTrust: 'Trust and security', aboutOfficers: 'For RSL officers',
    officersEyebrow: 'For RSL officers',
    h1: 'Pay honest VAT refunds faster. Stop abusive ones with evidence.',
    lede: 'TaxGuard reads every refund claim, checks it against invoices and supplier declarations, and sorts it into one of three lanes — with the reasons written in plain language.',
    ctaOfficer: 'Sign in as an officer', open: 'Open TaxGuard',
    boardCaption: 'Anonymised example claims, sorted by risk. No real taxpayers are shown.',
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
    trust: ['Every flag shows its reason and the evidence behind it', '2-step login for every officer account', 'Taxpayer data encrypted at rest', 'An audit log that cannot be quietly edited'],
    faqTitle: 'Frequently asked questions',
    faq: [
      ['Do I need an account to use these services?', 'Yes. Sign in with your taxpayer account. In this demo, use maluti, senqu or thababosiu with the password demo.'],
      ['When is my VAT return due?', 'In this demo, monthly VAT returns and payments are due on the 20th of the following month. Open the Tax deadlines tab on the right to see the next dates.'],
      ['How long does a refund take?', 'Most claims with matching invoices are fast-tracked. Claims that need a closer look go to an officer, who may ask you for documents.'],
      ['I disagree with a decision. What can I do?', 'Lodge an objection under Objections & Appeals. If you still disagree with the outcome, you can then appeal.'],
    ],
    newsTitle: 'What’s new in this prototype',
    news: [
      ['E-invoicing with Lekuka', 'Issue e-invoices with a verification code and QR code that buyers and officers can check.'],
      ['Objections and appeals online', 'Object to a decision on your claim and follow the outcome without visiting an office.'],
      ['Sesotho throughout', 'Switch any page to Sesotho with EN/ST at the top. Translations are drafts under review.'],
    ],
    foot1: 'Built for the Revenue Services Lesotho Taxathon, November 2026.',
    foot2: 'Prototype running on synthetic data only.',
    footNav: [['#officers', 'For RSL officers'], ['#how', 'How it works'], ['#trust', 'Trust'], ['#faq', 'FAQ']],
    relatedTitle: 'Related links', usefulTitle: 'Useful links', contactUs: 'Contact Us', publications: 'Publications & guides',
    footBottom: 'Taxathon prototype · synthetic data · not affiliated with any live RSL system',
    signIn: 'Sign in',
  },
  st: {
    heroA: 'Re ka u thusa joang', heroB: 'ka lekhetho la hau kajeno?', learn: 'Bala haholoanyane',
    groups: { individuals: 'Batho ka bomong', businesses: 'Likhoebo', customs: 'Malibohong', about: 'Ka rona' },
    customsPay: 'Lefa lekhetho la malibohong', customsGuides: 'Litaelo tsa malibohong', customsAsk: 'Botsa ka malibohong',
    aboutSolve: 'Seo TaxGuard e se rarollang', aboutHow: 'Kamoo kopo e tsamaeang', aboutTrust: 'Tšepo le tšireletso', aboutOfficers: 'Bakeng sa liofisiri tsa RSL',
    officersEyebrow: 'Bakeng sa liofisiri tsa RSL',
    h1: 'Lefa litefo tsa VAT tse nepahetseng kapele. Thibela tse sa nepahalang ka bopaki.',
    lede: 'TaxGuard e bala kopo e ’ngoe le e ’ngoe ea tefo, e e bapisa le li-invoice le seo barekisi ba se phatlalalitseng, ebe e e beha tseleng e ’ngoe ho tse tharo — ka mabaka a ngotsoeng ka puo e bonolo.',
    ctaOfficer: 'Kena joalo ka ofisiri', open: 'Bula TaxGuard',
    boardCaption: 'Mehlala ea likopo e sa boleleng mabitso, e hlophisitsoe ho ea ka kotsi. Ha ho balefi ba nnete ba bontšoang.',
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
    trust: ['Tlhokomeliso e ’ngoe le e ’ngoe e bontša lebaka la eona le bopaki', 'Ho kena ka mehato e ’meli bakeng sa ofisiri e ’ngoe le e ’ngoe', 'Lintlha tsa balefi ba lekhetho li notletsoe', 'Tlaleho ea liketso e ke keng ea fetoloa ka sekhukhu'],
    faqTitle: 'Lipotso tse botsoang khafetsa',
    faq: [
      ['Na ke hloka akhaonte ho sebelisa litšebeletso tsena?', 'E. Kena ka akhaonte ea hau ea molefi. Mohlaleng ona, sebelisa maluti, senqu kapa thababosiu ka phasewete demo.'],
      ['Poleloana ea ka ea VAT e lokela ho fihla neng?', 'Mohlaleng ona, lipoleloana le litefo tsa VAT tsa khoeli li lokela ho fihla ka la 20 la khoeli e latelang. Bula Matsatsi a ho lefa ka lehlakoreng le letona.'],
      ['Tefo e nka nako e kae?', 'Likopo tse nang le li-invoice tse lumellanang li tsamaea kapele. Tse hlokang tlhahlobo li ea ho ofisiri, e ka u kopang litokomane.'],
      ['Ha ke lumellane le qeto. Nka etsa joang?', 'Kenya khanyetso ho Likhanyetso le Boipiletso. Haeba u ntse u sa lumellane, u ka ipiletsa.'],
    ],
    newsTitle: 'Tse ncha mohlaleng ona',
    news: [
      ['Li-invoice tsa elektroniki ka Lekuka', 'Ntša li-invoice tse nang le khoutu ea netefatso le QR eo bareki le liofisiri ba ka e hlahlobang.'],
      ['Likhanyetso le boipiletso inthaneteng', 'Hanyetsa qeto ka kopo ea hau ’me u latele sephetho ntle le ho ea ofising.'],
      ['Sesotho hohle', 'Fetolela leqephe lefe kapa lefe ho Sesotho ka EN/ST holimo. Liphetolelo ke tsa nakoana.'],
    ],
    foot1: 'E hahetsoe Taxathon ea Revenue Services Lesotho, Pulungoana 2026.',
    foot2: 'Ke mohlala o sebelisang lintlha tsa boiqapelo feela.',
    footNav: [['#officers', 'Bakeng sa liofisiri'], ['#how', 'Kamoo e sebetsang'], ['#trust', 'Tšepo'], ['#faq', 'Lipotso']],
    relatedTitle: 'Lihokelo tse amanang', usefulTitle: 'Lihokelo tse thusang', contactUs: 'Ikopanye le rona', publications: 'Lingoliloeng le litaelo',
    footBottom: 'Mohlala oa Taxathon · lintlha tsa boiqapelo · ha o amane le sistimi efe kapa efe ea RSL',
    signIn: 'Kena',
  },
}

// Footer "Related links", as on the RSL site. Shown as names only: the prototype links to no outside sites.
const RELATED_LINKS = ['Lesotho Trade Information Portal', 'Ministry of Finance', 'Central Bank of Lesotho', 'SARS', 'SACU', 'ATAF', 'DCEO']

const LANE_STYLE: Record<Lane, { rail: string; text: string; soft: string }> = {
  fast: { rail: 'bg-fast', text: 'text-fast', soft: 'bg-fast-soft' },
  review: { rail: 'bg-review', text: 'text-review', soft: 'bg-review-soft' },
  audit: { rail: 'bg-audit', text: 'text-audit', soft: 'bg-audit-soft' },
}
const TRUST_ICONS = [FileCheck2, KeyRound, Fingerprint, ScrollText]

function Board({ t, lang }: { t: typeof T.en; lang: Lang }) {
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
                <article key={s.name.en} className="slip rounded-xl bg-white p-2.5 shadow-[0_1px_0_var(--color-line),0_8px_24px_-12px_rgb(0_32_159/0.35)] sm:p-3"
                  style={{ animationDelay: `${250 + i * 420 + ['fast', 'review', 'audit'].indexOf(l) * 140}ms` }}>
                  <div className="text-[13px] font-bold leading-snug sm:text-sm">{s.name[lang]}</div>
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

const FlagStripe = ({ h = 'h-1.5' }: { h?: string }) => (
  <div aria-hidden className={`flex ${h}`}><span className="flex-1 bg-flag-blue" /><span className="flex-1 bg-white" /><span className="flex-1 bg-leaf" /></div>
)

export default function Landing() {
  const t = useT(T)
  const { lang } = useLang()
  const user = session.user()
  const home = user ? (user.role === 'taxpayer' ? '/portal' : '/queue') : '/login'
  // every card links to its working portal feature; signed-out visitors sign in first and land on it
  const serviceHref = (k: ServiceKey) => (user?.role === 'taxpayer' ? `/portal/${k}` : `/login?next=${encodeURIComponent(`/portal/${k}`)}`)
  const label = (k: ServiceKey) => SERVICES.find(s => s.key === k)!.label

  const groups: NavGroup[] = [
    { label: { en: T.en.groups.individuals, st: T.st.groups.individuals }, items: (['returns', 'payments', 'tools', 'forms'] as ServiceKey[]).map(k => ({ label: label(k), to: serviceHref(k) })) },
    { label: { en: T.en.groups.businesses, st: T.st.groups.businesses }, items: (['einvoicing', 'returns', 'objections', 'payments'] as ServiceKey[]).map(k => ({ label: label(k), to: serviceHref(k) })) },
    { label: { en: T.en.groups.customs, st: T.st.groups.customs }, items: [
      { label: { en: T.en.customsPay, st: T.st.customsPay }, to: serviceHref('payments') },
      { label: { en: T.en.customsGuides, st: T.st.customsGuides }, to: serviceHref('forms') },
      { label: { en: T.en.customsAsk, st: T.st.customsAsk }, to: serviceHref('enquiries') },
    ] },
    { label: { en: T.en.groups.about, st: T.st.groups.about }, items: [
      { label: { en: T.en.aboutOfficers, st: T.st.aboutOfficers }, to: '#officers' },
      { label: { en: T.en.aboutSolve, st: T.st.aboutSolve }, to: '#solve' },
      { label: { en: T.en.aboutHow, st: T.st.aboutHow }, to: '#how' },
      { label: { en: T.en.aboutTrust, st: T.st.aboutTrust }, to: '#trust' },
    ] },
  ]

  return (
    <div className="site landing min-h-full bg-white">
      <FlagStripe />
      <SiteNav groups={groups} serviceHref={serviceHref} loginHref={home} signedIn={!!user} />

      <main>
        {/* hero: tall photo left, serif headline right, service cards overlapping the photo */}
        <section aria-labelledby="hero-title" className="lg:grid lg:grid-cols-[30%_1fr]">
          <div className="h-[220px] overflow-hidden bg-brand-soft lg:h-[900px]">
            <img src="/hero.jpg" alt="" onError={e => { e.currentTarget.style.display = 'none' }} className="h-full w-full object-cover object-[30%_55%] lg:object-[24%_50%]" />
          </div>
          <div className="min-w-0 px-4 pb-16 pt-6 sm:px-6 lg:pb-24 lg:pl-16 lg:pr-12 lg:pt-20">
            <h1 id="hero-title" className="font-caslon text-[36px] leading-[1.15] tracking-[-0.01em] text-ink lg:text-[64px] lg:leading-[1.1]">
              {t.heroA}<br className="hidden sm:block" /> {t.heroB}
            </h1>
            <ServiceCarousel className="relative z-10 mt-8 lg:-ml-[13vw] lg:mt-16" items={SERVICES.map(s => ({
              key: s.key,
              node: (
                <div className="relative flex w-full flex-col rounded-sm bg-[#F8F6F4] p-6 transition-shadow focus-within:shadow-lg hover:shadow-lg sm:p-8">
                  <s.icon size={40} strokeWidth={1.25} className="text-brand" aria-hidden />
                  <h2 className="mt-5 text-[24px] font-normal leading-[1.15] tracking-[-0.01em] text-ink sm:mt-6 sm:text-[28px]">{s.label[lang]}</h2>
                  <p className="mt-3 text-[15px] leading-relaxed text-muted">{CARD_TEXT[s.key][lang]}</p>
                  <Link to={serviceHref(s.key)} className="mt-auto inline-flex items-center gap-0.5 pt-6 font-medium text-brand after:absolute after:inset-0 hover:underline"
                    aria-label={`${t.learn}: ${s.label[lang]}`}>
                    {t.learn}<ChevronRight size={17} aria-hidden />
                  </Link>
                </div>
              ),
            }))} />
          </div>
        </section>

        {/* the original TaxGuard pitch, kept for RSL officers and the judges */}
        <section id="officers" aria-labelledby="officers-title" className="scroll-mt-4 border-t border-line bg-paper">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
            <div>
              <p className="text-sm font-bold uppercase tracking-widest text-brand">{t.officersEyebrow}</p>
              <h2 id="officers-title" className="mt-3 break-words text-[2rem] font-medium leading-[1.1] tracking-[-0.02em] sm:text-5xl">{t.h1}</h2>
              <p className="mt-5 max-w-[34rem] text-lg leading-relaxed text-muted">{t.lede}</p>
              <Link to={home} className="mt-8 inline-flex items-center rounded-full bg-brand px-6 py-3 font-bold text-white hover:bg-brand-dark">
                {user ? t.open : t.ctaOfficer}
              </Link>
            </div>
            <Board t={t} lang={lang} />
          </div>
        </section>

        <SolveTogether />

        <section id="how" className="scroll-mt-4 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
            <h2 className="text-4xl font-medium tracking-[-0.025em] sm:text-5xl">{t.flowTitle}</h2>
            <ol className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {t.steps.map(([head, body], i) => (
                <li key={head} className="relative">
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-brand font-bold text-white num">{i + 1}</span>
                    {i < 3 && <span aria-hidden className="hidden h-px flex-1 bg-brand/25 lg:block" />}
                  </div>
                  <h3 className="mt-5 text-xl font-medium">{head}</h3>
                  <p className="mt-1.5 max-w-[30ch] leading-relaxed text-muted">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="trust" className="relative scroll-mt-4 overflow-hidden bg-gradient-to-br from-[#0b1430] via-[#00177a] to-brand text-white">
          {/* soft glows over the navy → Lesotho blue gradient */}
          <div aria-hidden className="pointer-events-none absolute -right-32 -top-40 h-[28rem] w-[28rem] rounded-full bg-[#3b5bff]/35 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-48 left-1/4 h-[24rem] w-[24rem] rounded-full bg-leaf/20 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:py-24">
            <div>
              <h2 className="text-4xl font-medium leading-[1.08] tracking-[-0.025em] sm:text-5xl">{t.trustTitle}</h2>
              <p className="mt-4 max-w-[46ch] text-lg leading-relaxed text-white/80">{t.trustText}</p>
            </div>
            <ul className="grid gap-5 self-center">
              {t.trust.map((x, i) => {
                const Icon = TRUST_ICONS[i]
                return <li key={i} className="flex items-start gap-3 text-lg"><Icon size={22} className="mt-0.5 shrink-0 text-[#7fe0ab]" aria-hidden />{x}</li>
              })}
            </ul>
          </div>
        </section>

        <section className="bg-white">
          <div className="mx-auto grid max-w-6xl gap-14 px-4 py-20 sm:px-6 lg:grid-cols-[1.4fr_1fr]">
            <div id="faq" className="scroll-mt-4">
              <h2 className="text-3xl font-medium tracking-[-0.02em]">{t.faqTitle}</h2>
              <div className="mt-6 divide-y divide-line border-y border-line">
                {t.faq.map(([q, a]) => (
                  <details key={q} className="group py-4">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg">
                      {q}<ChevronRight size={18} className="shrink-0 text-brand transition-transform group-open:rotate-90" aria-hidden />
                    </summary>
                    <p className="mt-2 leading-relaxed text-muted">{a}</p>
                  </details>
                ))}
              </div>
            </div>
            <div id="news" className="scroll-mt-4">
              <h2 className="text-3xl font-medium tracking-[-0.02em]">{t.newsTitle}</h2>
              <ul className="mt-6 space-y-6">
                {t.news.map(([h, b]) => (
                  <li key={h} className="border-l-2 border-brand pl-4">
                    <h3 className="font-medium">{h}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{b}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-ink text-white">
        <FlagStripe h="h-1" />
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.3fr_1fr_1fr]">
          <div>
            <Logo light />
            <p className="mt-4 text-sm text-gray-300">{t.foot1}</p>
            <p className="text-sm text-gray-300">{t.foot2}</p>
          </div>
          <div>
            <h2 className="mb-3 border-b-2 border-[#5b7cff] pb-1.5 text-sm font-bold uppercase tracking-wide">{t.relatedTitle}</h2>
            <ul className="space-y-2 text-sm text-gray-300">
              {RELATED_LINKS.map(l => <li key={l}>{l}</li>)}
            </ul>
          </div>
          <nav aria-label="Footer">
            <h2 className="mb-3 border-b-2 border-[#5b7cff] pb-1.5 text-sm font-bold uppercase tracking-wide">{t.usefulTitle}</h2>
            <ul className="space-y-2 text-sm">
              <li><Link to={serviceHref('enquiries')} className="text-gray-300 hover:text-white hover:underline">{t.contactUs}</Link></li>
              {t.footNav.map(([href, l]) => <li key={href}><a href={href} className="text-gray-300 hover:text-white hover:underline">{l}</a></li>)}
              <li><Link to={serviceHref('forms')} className="text-gray-300 hover:text-white hover:underline">{t.publications}</Link></li>
              <li><Link to={home} className="font-bold text-[#9fb4ff] hover:underline">{user ? t.open : t.signIn}</Link></li>
            </ul>
          </nav>
        </div>
        <p className="border-t border-white/10 px-4 py-4 text-center text-xs text-gray-400">{t.footBottom}</p>
      </footer>

      <DeadlinesTab toolHref={serviceHref('tools')} />
    </div>
  )
}
