import { useState } from 'react'
import { Download, Search } from 'lucide-react'
import { useT } from '../../lib/i18n'
import { Card } from '../../components/ui'
import { inputCls, PageTitle } from './fields'

// Demo guides written for this prototype. They are NOT official RSL forms: names and steps are illustrative.
type Doc = { id: string; title: string; topic: string; summary: string; steps: string[] }
const DOCS: Doc[] = [
  { id: 'vat-return', title: 'How to file a monthly VAT return', topic: 'VAT',
    summary: 'Filing your VAT return online, step by step.',
    steps: ['Sign in to the portal with your TIN account.', 'Open "File your tax returns".', 'Enter output VAT on your sales and input VAT on your purchases for the period.',
      'If input VAT is more than output VAT, the difference is a refund claim.', 'Submit by the 20th of the month after the period ends.', 'Keep your invoices for at least 5 years.'] },
  { id: 'vat-refund', title: 'VAT refund claim: documents checklist', topic: 'VAT',
    summary: 'What to have ready so your refund is not delayed.',
    steps: ['Tax invoices for every purchase above M 1 000 (clear photo or PDF).', 'Customs entries for imported goods.', 'Export documents for zero-rated sales.',
      'Bank statement showing the account the refund should be paid into.', 'For capital purchases: the supplier contract and delivery note.'] },
  { id: 'payments', title: 'Paying tax online (e-Payments)', topic: 'Payments',
    summary: 'Payment methods and how to use your payment reference.',
    steps: ['Open "e-Payments" and choose the tax type and period.', 'Pick bank transfer, M-Pesa, EcoCash or card.', 'Write down the payment reference (PRN) you get.',
      'Use the PRN as the reference on your bank transfer so the payment is matched to your account.'] },
  { id: 'objection', title: 'Objecting to a decision', topic: 'Disputes',
    summary: 'How objections and appeals work.',
    steps: ['Lodge an objection within the time limit stated on the decision.', 'Explain clearly why the decision is wrong and attach evidence.',
      'RSL reviews the objection and tells you the outcome: allowed, partly allowed or disallowed.', 'If you still disagree, you can lodge an appeal against the objection decision.'] },
  { id: 'einvoice', title: 'Issuing e-invoices (Lekuka)', topic: 'E-Invoicing',
    summary: 'What every e-invoice must show.',
    steps: ['Your name and TIN, and the buyer’s name (and TIN if registered).', 'Invoice date and a unique invoice number (given by the system).',
      'Each item with quantity, unit price and VAT rate.', 'The verification code, so the buyer and RSL can check the invoice is genuine.', 'Cancel an invoice instead of deleting it if it was issued in error.'] },
  { id: 'registration', title: 'Registering for VAT', topic: 'Registration',
    summary: 'When you must register and what you need.',
    steps: ['Check whether your yearly taxable sales are above the VAT registration threshold.', 'Have your company registration documents and ID ready.',
      'Give your physical and postal address and bank details.', 'Once registered you must charge VAT and file a return every period, even a nil return.'] },
]

const T = {
  en: { title: 'Find Forms & Instructions', sub: 'Guides you can read here or download. These are demo guides, not official RSL forms.', search: 'Search guides', download: 'Download', none: 'No guide matches your search.' },
  st: { title: 'Fumana Liforomo le Litaelo', sub: 'Litaelo tseo u ka li balang mona kapa ua li jarolla. Ke litaelo tsa mohlala, eseng liforomo tsa RSL.', search: 'Batla litaelo', download: 'Jarolla', none: 'Ha ho taelo e lumellanang le seo u se batlang.' },
}

function download(d: Doc) {
  const text = `${d.title}\n${'='.repeat(d.title.length)}\n\n${d.summary}\n\n${d.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\n-- Demo guide from the TaxGuard Taxathon prototype. Not an official RSL document.\n`
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = `${d.id}.txt`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function Forms() {
  const t = useT(T)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const hits = DOCS.filter(d => `${d.title} ${d.topic} ${d.summary}`.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <>
      <PageTitle title={t.title} sub={t.sub} />
      <label className="relative block">
        <span className="sr-only">{t.search}</span>
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
        <input className={`${inputCls} mt-0 pl-9`} placeholder={t.search} value={q} onChange={e => setQ(e.target.value)} />
      </label>
      <Card pad={false}>
        {hits.length === 0 ? <p className="p-4 text-sm text-muted">{t.none}</p> : (
          <ul>
            {hits.map(d => (
              <li key={d.id} className="border-b border-line last:border-0">
                <div className="flex items-start gap-3 p-3">
                  <button className="flex-1 text-left" aria-expanded={open === d.id} onClick={() => setOpen(open === d.id ? null : d.id)}>
                    <span className="text-[11px] font-bold uppercase tracking-wide text-brand">{d.topic}</span>
                    <span className="block font-semibold">{d.title}</span>
                    <span className="block text-sm text-muted">{d.summary}</span>
                  </button>
                  <button onClick={() => download(d)} className="shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-brand ring-1 ring-line hover:bg-brand-soft">
                    <Download size={15} aria-hidden />{t.download}
                  </button>
                </div>
                {open === d.id && (
                  <ol className="list-decimal pl-9 pr-4 pb-3 space-y-1 text-sm">{d.steps.map(s => <li key={s}>{s}</li>)}</ol>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}
