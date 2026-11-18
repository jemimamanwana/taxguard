import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronRight, FileWarning, Receipt } from 'lucide-react'
import { useT } from '../../lib/i18n'
import { api } from '../../lib/api'
import { M } from '../../lib/format'
import { Btn, Card, ErrorBox, Modal, Spinner, useAsync } from '../../components/ui'
import InvoiceScanner, { type ScanText } from '../../components/InvoiceScanner'
import { money } from './efiling'

type Period = { tax_type: string; tax_name: string; period: string; start: string; end: string; due_date: string; status: 'FILED' | 'UNFILED'; overdue: boolean; message: string; receipt: string | null; version: number; net_vat: number | null }
type Hist = { tax_type: string; tax_name: string; period: string; version: number; nil: boolean; receipt: string; net_vat: number; claim_id: number | null; filed_at: string }
type ClaimRow = { claim_id: number; period: string; refund_claimed: number; status: string; status_text: string; documents_requested: string | null; message: string | null }

// Sesotho: draft translations - native-speaker review needed.
const T = {
  en: {
    title: 'E-File', sub: 'Choose a return to file or view. Monthly returns are due on the 20th of the following month; the annual income tax return by 30 June.',
    taxType: 'Tax Type', period: 'Period', due: 'Due Date', status: 'Status', message: 'Message', all: 'All', filed: 'Filed', unfiled: 'Unfiled',
    vat: 'Value Added Tax', none: 'No periods match.', overdue: 'OVERDUE',
    history: 'E-File History', histNone: 'Returns you file here appear in this list with their receipt numbers.',
    version: 'Version', receipt: 'Receipt', filedOn: 'Filed on', net: 'Amount', nil: 'Nil return', amended: 'Amended', original: 'Original',
    payable: 'payable', refundable: 'refundable', claims: 'My refund claims', claimsSub: 'Refund returns become refund claims. Follow them here and add invoice photos when asked.',
    refund: 'Refund', addInv: 'Add invoice photos', docs: 'Documents requested', noClaims: 'No refund claims yet.',
    scan: { pick: 'Choose a photo', camera: 'Take photo of invoice', reading: 'Reading your invoice…', attach: 'Add to claim', checks: 'Checks', fields: 'What we read' } as ScanText,
  },
  st: {
    title: 'E-File', sub: 'Khetha poleloana ho e faela kapa ho e sheba. Lipoleloana tsa khoeli li lokela ho fihla ka la 20 la khoeli e latelang; ea selemo ea lekhetho la chelete ka la 30 Phupjane.',
    taxType: 'Mofuta oa lekhetho', period: 'Nako', due: 'Letsatsi la ho qetela', status: 'Boemo', message: 'Molaetsa', all: 'Tsohle', filed: 'E faetsoe', unfiled: 'Ha e so faeloe',
    vat: 'Value Added Tax', none: 'Ha ho nako e lumellanang.', overdue: 'E FETILE NAKO',
    history: 'Nalane ea E-File', histNone: 'Lipoleloana tseo u li faelang mona li tla hlaha lethathamong lena le linomoro tsa tsona tsa rasiti.',
    version: 'Phetolelo', receipt: 'Rasiti', filedOn: 'E faetsoe ka', net: 'Chelete', nil: 'Poleloana ea lefeela', amended: 'E fetotsoe', original: 'Ea pele',
    payable: 'e lokelang ho lefuoa', refundable: 'e lokelang ho khutlisoa', claims: 'Likopo tsa ka tsa tefo', claimsSub: 'Lipoleloana tsa tefo li fetoha likopo tsa tefo. Li latele mona ’me u kenye lifoto tsa li-invoice ha u kopuoa.',
    refund: 'Tefo', addInv: 'Kenya lifoto tsa li-invoice', docs: 'Litokomane tse hlokahalang', noClaims: 'Ha ho likopo tsa tefo hajoale.',
    scan: { pick: 'Khetha foto', camera: 'Nka foto ea invoice', reading: 'Re bala invoice ea hau…', attach: 'Kenya kopong', checks: 'Litlhahlobo', fields: 'Seo re se balileng' } as ScanText,
  },
}

const thCls = 'px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-white'
const filterCls = 'w-full rounded border border-line bg-white px-2 py-1 text-xs font-normal normal-case tracking-normal text-ink'

export function StatusPill({ status, overdue, t }: { status: string; overdue?: boolean; t: { overdue: string } }) {
  if (status === 'FILED') return <span className="inline-flex rounded bg-fast-soft px-2 py-0.5 text-xs font-bold tracking-wide text-fast">FILED</span>
  return <span className={`inline-flex rounded px-2 py-0.5 text-xs font-bold tracking-wide ${overdue ? 'bg-audit-soft text-audit' : 'bg-review-soft text-review'}`}>{overdue ? t.overdue : 'UNFILED'}</span>
}

export default function Returns() {
  const t = useT(T)
  const nav = useNavigate()
  const periods = useAsync<{ periods: Period[]; tax_types: { code: string; name: string }[] }>(() => api('/portal/efile'), [])
  const hist = useAsync<{ history: Hist[] }>(() => api('/portal/efile/history'), [])
  const claims = useAsync<{ claims: ClaimRow[] }>(() => api('/portal/claims'), [])
  const [fPeriod, setFPeriod] = useState('')
  const [fTax, setFTax] = useState('')
  const [fStatus, setFStatus] = useState('')
  const [scanFor, setScanFor] = useState<number | null>(null)

  const rows = (periods.data?.periods ?? []).filter(p => p.period.toLowerCase().includes(fPeriod.trim().toLowerCase()) && (!fStatus || p.status === fStatus) && (!fTax || p.tax_type === fTax))
  const href = (p: Period) => (p.tax_type === 'VAT' ? `/portal/returns/${p.period}` : `/portal/returns/${p.tax_type}/${p.period}`)
  const open = (p: Period) => nav(href(p))

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <p className="mt-1 text-sm text-muted">{t.sub}</p>
      </div>

      <section className="overflow-hidden rounded-xl border border-line bg-white">
        {periods.loading && !periods.data ? <Spinner /> : <ErrorBox error={periods.error} />}
        {periods.data && (
          <>
            {/* desktop: RSL-style table with a filter row under the header */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-brand">
                    <th className={thCls}>{t.taxType}</th><th className={thCls}>{t.period}</th><th className={thCls}>{t.due}</th>
                    <th className={thCls}>{t.status}</th><th className={thCls}>{t.message}</th><th className="w-8 bg-brand" />
                  </tr>
                  <tr className="bg-paper">
                    <th className="px-3 py-1.5"><select aria-label={`${t.taxType} filter`} className={filterCls} value={fTax} onChange={e => setFTax(e.target.value)}><option value="">{t.all}</option>{periods.data.tax_types.map(x => <option key={x.code} value={x.code}>{x.name}</option>)}</select></th>
                    <th className="px-3 py-1.5"><input aria-label={`${t.period} filter`} className={filterCls} placeholder="2026-10" value={fPeriod} onChange={e => setFPeriod(e.target.value)} /></th>
                    <th className="px-3 py-1.5" />
                    <th className="px-3 py-1.5">
                      <select aria-label={`${t.status} filter`} className={filterCls} value={fStatus} onChange={e => setFStatus(e.target.value)}>
                        <option value="">{t.all}</option><option value="UNFILED">{t.unfiled}</option><option value="FILED">{t.filed}</option>
                      </select>
                    </th>
                    <th className="px-3 py-1.5" /><th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map(p => (
                    <tr key={p.tax_type + p.period} onClick={() => open(p)} onKeyDown={e => e.key === 'Enter' && open(p)} tabIndex={0}
                      className={`cursor-pointer border-t border-line hover:bg-brand-soft/50 focus-visible:bg-brand-soft/50 ${p.status === 'UNFILED' ? 'bg-review-soft/30' : ''}`}>
                      <td className="px-3 py-3">{p.tax_name}</td>
                      <td className="px-3 py-3 num whitespace-nowrap">{p.start} – {p.end}</td>
                      <td className="px-3 py-3 num whitespace-nowrap">{p.due_date}</td>
                      <td className="px-3 py-3"><StatusPill status={p.status} overdue={p.overdue} t={t} /></td>
                      <td className="px-3 py-3 text-muted num">{p.message}</td>
                      <td className="pr-3"><ChevronRight size={16} className="text-muted" aria-hidden /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* phones: one card per period */}
            <div className="md:hidden">
              <div className="flex gap-2 border-b border-line bg-paper p-2">
                <select aria-label={`${t.taxType} filter`} className={filterCls} value={fTax} onChange={e => setFTax(e.target.value)}><option value="">{t.all}</option>{periods.data.tax_types.map(x => <option key={x.code} value={x.code}>{x.name}</option>)}</select>
                <input aria-label={`${t.period} filter`} className={filterCls} placeholder={t.period} value={fPeriod} onChange={e => setFPeriod(e.target.value)} />
                <select aria-label={`${t.status} filter`} className={filterCls} value={fStatus} onChange={e => setFStatus(e.target.value)}>
                  <option value="">{t.all}</option><option value="UNFILED">{t.unfiled}</option><option value="FILED">{t.filed}</option>
                </select>
              </div>
              <ul>
                {rows.map(p => (
                  <li key={p.tax_type + p.period} className="border-b border-line last:border-0">
                    <Link to={href(p)} className={`flex items-center gap-3 px-3 py-3 ${p.status === 'UNFILED' ? 'bg-review-soft/30' : ''}`}>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2"><span className="font-semibold num">{p.period}</span><StatusPill status={p.status} overdue={p.overdue} t={t} /></div>
                        <div className="text-xs text-muted">{p.tax_name} · {t.due} <span className="num">{p.due_date}</span></div>
                        <div className="truncate text-xs text-muted num">{p.message}</div>
                      </div>
                      <ChevronRight size={16} className="text-muted" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            {!rows.length && <p className="p-6 text-center text-sm text-muted">{t.none}</p>}
          </>
        )}
      </section>

      <Card title={<span className="flex items-center gap-1.5"><Receipt size={16} className="text-brand" aria-hidden />{t.history}</span>} pad={false}>
        {hist.loading && !hist.data ? <Spinner /> : <ErrorBox error={hist.error} />}
        {hist.data && (hist.data.history.length === 0 ? <p className="p-4 text-sm text-muted">{t.histNone}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-paper text-left text-xs text-muted">
                <tr><th className="px-3 py-2">{t.taxType}</th><th className="px-3 py-2">{t.period}</th><th className="px-3 py-2">{t.version}</th><th className="px-3 py-2">{t.receipt}</th><th className="px-3 py-2">{t.filedOn}</th><th className="px-3 py-2 text-right">{t.net}</th></tr>
              </thead>
              <tbody>
                {hist.data.history.map(h => (
                  <tr key={h.receipt} className="cursor-pointer border-t border-line hover:bg-brand-soft/40" onClick={() => nav(h.tax_type === 'VAT' ? `/portal/returns/${h.period}` : `/portal/returns/${h.tax_type}/${h.period}`)}>
                    <td className="px-3 py-2">{h.tax_name}</td>
                    <td className="px-3 py-2 num">{h.period}</td>
                    <td className="px-3 py-2">{h.version}<span className="ml-1.5 text-xs text-muted">{h.nil ? t.nil : h.version > 1 ? t.amended : t.original}</span></td>
                    <td className="px-3 py-2 font-medium num">{h.receipt}</td>
                    <td className="px-3 py-2 num whitespace-nowrap">{h.filed_at.slice(0, 16).replace('T', ' ')}</td>
                    <td className="px-3 py-2 text-right num whitespace-nowrap">M {money(h.net_vat)} <span className="text-xs text-muted">{h.net_vat < 0 ? t.refundable : h.net_vat > 0 ? t.payable : ''}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </Card>

      <Card title={t.claims}>
        <p className="-mt-1 mb-3 text-sm text-muted">{t.claimsSub}</p>
        {claims.loading && !claims.data ? <Spinner /> : <ErrorBox error={claims.error} />}
        {claims.data && (claims.data.claims.length === 0 ? <p className="text-sm text-muted">{t.noClaims}</p> : (
          <ul className="space-y-2">
            {claims.data.claims.slice(0, 6).map(c => (
              <li key={c.claim_id} className={`rounded-lg border p-3 ${c.status === 'docs_requested' ? 'border-review' : 'border-line'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-muted">#{c.claim_id} · {t.period} <span className="num">{c.period}</span></div>
                    <div className="font-semibold num">{t.refund}: {M(c.refund_claimed)}</div>
                  </div>
                  <div className={`text-sm font-medium ${c.status === 'docs_requested' ? 'text-review' : c.status === 'approved' ? 'text-fast' : ''}`}>{c.status_text}</div>
                </div>
                {c.documents_requested && (
                  <div className="mt-2 rounded-lg bg-review-soft p-2 text-sm">
                    <div className="flex items-center gap-1 font-medium"><FileWarning size={15} aria-hidden />{t.docs}</div>
                    <div className="whitespace-pre-line">{c.documents_requested}</div>
                    {c.message && <div className="mt-1 text-xs text-muted">“{c.message}”</div>}
                  </div>
                )}
                {['pending', 'docs_requested'].includes(c.status) && <Btn tone="ghost" className="mt-2" onClick={() => setScanFor(c.claim_id)}>{t.addInv}</Btn>}
              </li>
            ))}
          </ul>
        ))}
      </Card>

      <Modal open={scanFor != null} onClose={() => { setScanFor(null); claims.reload() }} title={`${t.addInv} · #${scanFor}`} wide>
        {scanFor != null && <InvoiceScanner claimId={scanFor} samples text={t.scan} />}
      </Modal>
    </>
  )
}
