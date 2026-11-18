import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Briefcase, Building2, Landmark, Receipt, type LucideIcon } from 'lucide-react'
import { useT } from '../../lib/i18n'
import { api } from '../../lib/api'
import { ErrorBox, Spinner, useAsync } from '../../components/ui'
import { money } from './efiling'
import { PageTitle } from './fields'

type Bal = { code: string; name: string; balance: number; overdue: number }
type Line = { date: string; tax_type: string; description: string; reference: string | null; amount: number; balance: number }
type Data = { taxpayer: { tin: string; name: string }; balances: Bal[]; statement: Line[] }

const ICON: Record<string, LucideIcon> = { VAT: Receipt, PAYE: Briefcase, WHT: Landmark, CIT: Building2 }
const PAY_TAX: Record<string, string> = { VAT: 'VAT', PAYE: 'PAYE', WHT: 'Withholding Tax', CIT: 'Income Tax' }
const lastPeriod = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7) }

// Sesotho: draft translations - native-speaker review needed.
const T = {
  en: {
    title: 'My account', sub: 'What you owe RSL, or what RSL owes you, for each tax type. A figure in brackets is a credit in your favour.',
    owe: 'You owe', credit: 'In your favour', clear: 'Up to date', overdue: 'Overdue', pay: 'Pay now',
    statement: 'Recent account statement', all: 'All tax types', taxType: 'Tax Type', date: 'Date', desc: 'Description', receipt: 'Receipt', total: 'Total', running: 'Running Balance',
    none: 'No transactions in the last 12 months.', note: 'Synthetic history: VAT returns filed before the portal are shown as paid on their due date.',
  },
  st: {
    title: 'Akhaonte ea ka', sub: 'Seo u se kolotang RSL, kapa seo RSL e u kolotang sona, bakeng sa mofuta o mong le o mong oa lekhetho. Palo e ka masakaneng ke mokoloto oa hau.',
    owe: 'U kolota', credit: 'Molemong oa hau', clear: 'U maemong', overdue: 'E fetile nako', pay: 'Lefa joale',
    statement: 'Tlaleho ea morao-rao ea akhaonte', all: 'Mefuta eohle', taxType: 'Mofuta oa lekhetho', date: 'Letsatsi', desc: 'Tlhaloso', receipt: 'Rasiti', total: 'Kakaretso', running: 'Chelete e setseng',
    none: 'Ha ho liketso likhoeling tse 12 tse fetileng.', note: 'Nalane ea boiqapelo: lipoleloana tsa VAT tse faetsoeng pele ho portal li bontšoa li lefiloe ka letsatsi la tsona.',
  },
}

export default function Account() {
  const t = useT(T)
  const data = useAsync<Data>(() => api('/portal/account'), [])
  const [tax, setTax] = useState('')
  const d = data.data
  const lines = (d?.statement ?? []).filter(l => !tax || l.tax_type === tax)
  return (
    <>
      <PageTitle title={t.title} sub={t.sub} />
      {data.loading && !d ? <Spinner /> : <ErrorBox error={data.error} />}
      {d && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {d.balances.map(b => {
              const Icon = ICON[b.code] ?? Receipt
              const tone = b.balance > 0.005 ? (b.overdue > 0.005 ? 'text-audit' : 'text-ink') : b.balance < -0.005 ? 'text-fast' : 'text-muted'
              return (
                <button key={b.code} onClick={() => setTax(tax === b.code ? '' : b.code)} aria-pressed={tax === b.code}
                  className={`flex items-start gap-3 rounded-xl border bg-white p-3 text-left transition ${tax === b.code ? 'border-brand ring-1 ring-brand' : 'border-line hover:border-brand/50'}`}>
                  <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand sm:flex"><Icon size={19} aria-hidden /></span>
                  <span className="min-w-0">
                    <span className="block text-xs text-muted">{b.name}</span>
                    <span className={`block whitespace-nowrap text-base font-semibold leading-tight num sm:text-lg ${tone}`}>{money(b.balance)}</span>
                    <span className={`block text-[11px] ${b.overdue > 0.005 ? 'font-semibold text-audit' : 'text-muted'}`}>
                      {b.balance > 0.005 ? (b.overdue > 0.005 ? `${t.overdue} ${money(b.overdue)}` : t.owe) : b.balance < -0.005 ? t.credit : t.clear}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
          {d.balances.some(b => b.balance > 0.005) && (
            <div className="flex flex-wrap gap-2">
              {d.balances.filter(b => b.balance > 0.005).map(b => (
                <Link key={b.code} to={`/portal/payments?tax=${encodeURIComponent(PAY_TAX[b.code])}&period=${lastPeriod()}&amount=${b.balance}`}
                  className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3 py-2 text-xs font-bold uppercase tracking-wide text-white hover:bg-brand-dark">
                  {t.pay} · {b.name} · M {money(b.balance)}
                </Link>
              ))}
            </div>
          )}

          <section className="overflow-hidden rounded-xl border border-line bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <h2 className="text-sm font-bold uppercase tracking-wide">{t.statement}</h2>
              <select aria-label={t.taxType} value={tax} onChange={e => setTax(e.target.value)} className="rounded-md border border-line bg-white px-2 py-1 text-sm">
                <option value="">{t.all}</option>{d.balances.map(b => <option key={b.code} value={b.code}>{b.name}</option>)}
              </select>
            </div>
            {lines.length === 0 ? <p className="p-4 text-sm text-muted">{t.none}</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="bg-brand text-left text-xs uppercase tracking-wide text-white">
                    <tr><th className="px-3 py-2.5">{t.taxType}</th><th className="px-3 py-2.5">{t.date}</th><th className="px-3 py-2.5">{t.desc}</th><th className="px-3 py-2.5">{t.receipt}</th><th className="px-3 py-2.5 text-right">{t.total}</th><th className="px-3 py-2.5 text-right">{t.running}</th></tr>
                  </thead>
                  <tbody>
                    {lines.map((l, i) => (
                      <tr key={i} className="border-t border-line">
                        <td className="px-3 py-2 font-medium">{l.tax_type}</td>
                        <td className="px-3 py-2 num whitespace-nowrap">{l.date}</td>
                        <td className="px-3 py-2">{l.description}</td>
                        <td className="px-3 py-2 num text-muted">{l.reference}</td>
                        <td className={`px-3 py-2 text-right num ${l.amount < 0 ? 'text-fast' : ''}`}>{money(l.amount)}</td>
                        <td className="px-3 py-2 text-right num font-medium">{money(l.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="border-t border-line px-4 py-2 text-xs text-muted">{t.note}</p>
          </section>
        </>
      )}
    </>
  )
}
