import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2, ChevronLeft, FilePenLine, Plus, Printer, Send, Trash2, X } from 'lucide-react'
import { useT } from '../../lib/i18n'
import { api } from '../../lib/api'
import { ErrorBox, Modal, Spinner, useAsync } from '../../components/ui'
import { money, r2 } from './efiling'
import { StatusPill } from './Returns'

type WhtType = { id: string; label: string; rate: number }
type WhtRow = { key: string; payee_name: string; payee_tin: string; payment_type: string; gross: string }
type Data = {
  header: { tin: string; legal_name: string; physical_address: string; postal_address: string; district: string; tax_type: string; tax_code: string; period: string; period_label: string; due_date: string; version: number }
  status: 'FILED' | 'UNFILED'; legacy: boolean; receipt: string | null
  filing: { version: number; nil: boolean; data: Record<string, unknown> & { rows?: { payee_name: string; payee_tin: string; payment_type: string; gross_payment: number }[] }; liability: number; receipt: string; filed_at: string } | null
  wht_types: WhtType[]; cit_rates: { standard: number; manufacturing: number }
}
type Result = { receipt: string; version: number; tax_type: string; period: string; nil: boolean; liability: number; filed_at: string }

// Sesotho: draft translations - native-speaker review needed.
const T = {
  en: {
    back: 'E-File', submit: 'Submit', nil: 'Submit nil return', amend: 'Amend return', print: 'Print', cancelAmend: 'Cancel amendment', receipt: 'Receipt', filedOn: 'Filed',
    tin: 'TIN', legal: 'Legal Name', phys: 'Physical Address', postal: 'Postal Address', district: 'District', period: 'Period', taxType: 'Tax Type', version: 'Version', due: 'Due Date',
    legacy: 'This return was filed before the online service, so only its receipt is shown. Choose Amend return to file a corrected version.',
    employees: 'Number of employees paid', gross: 'Gross remuneration paid (M)', paye: 'PAYE deducted from employees (M)', payePayable: 'PAYE payable',
    payees: 'Payments subject to withholding tax', payee: 'Payee name', payeeTin: 'Payee TIN (if known)', ptype: 'Payment type', grossPay: 'Gross payment (M)', rate: 'Rate', withheld: 'Tax withheld',
    addPayee: 'Add payment', remove: 'Remove', choose: 'Choose…', whtPayable: 'Withholding tax payable', totalGross: 'Total payments',
    turnover: 'Turnover (sales)', other: 'Other income', cos: 'Cost of sales', opex: 'Operating expenses', allow: 'Capital allowances', manuf: 'Qualifying manufacturing income (10% rate)',
    prov: 'Provisional tax already paid', taxable: 'Taxable income', citRate: 'Tax rate', taxDue: 'Income tax for the year', citPayable: 'Income tax payable', citRefund: 'Overpaid (credit)',
    rateNote: 'Rates are placeholders for the prototype. Confirm them against the Income Tax Act before relying on them.',
    nilText: 'A nil return tells RSL there was nothing to declare for this period.',
    declare: 'I declare that the information in this return is true, correct and complete.', cancel: 'Cancel', submitting: 'Submitting…',
    confirm: 'Submit return', doneTitle: 'Return filed', doneText: 'Your return has been received.', payNow: 'Pay now', backToList: 'Back to E-File', nothing: 'Nothing to pay',
    required: 'Complete the highlighted fields first.',
  },
  st: {
    back: 'E-File', submit: 'Romela', nil: 'Romela poleloana ea lefeela', amend: 'Fetola poleloana', print: 'Hatisa', cancelAmend: 'Hlakola phetoho', receipt: 'Rasiti', filedOn: 'E faetsoe',
    tin: 'TIN', legal: 'Lebitso la molao', phys: 'Aterese ea sebaka', postal: 'Aterese ea poso', district: 'Setereke', period: 'Nako', taxType: 'Mofuta oa lekhetho', version: 'Phetolelo', due: 'Letsatsi la ho qetela',
    legacy: 'Poleloana ena e faetsoe pele ho tšebeletso ea inthanete, kahoo ho bontšoa rasiti feela. Khetha Fetola poleloana ho faela phetolelo e lokisitsoeng.',
    employees: 'Palo ea basebetsi ba lefiloeng', gross: 'Moputso o felletseng o lefiloeng (M)', paye: 'PAYE e khaotsoeng ho basebetsi (M)', payePayable: 'PAYE e lokelang ho lefuoa',
    payees: 'Litefo tse khaoloang lekhetho', payee: 'Lebitso la ea lefuoang', payeeTin: 'TIN ea ea lefuoang (haeba e tsejoa)', ptype: 'Mofuta oa tefo', grossPay: 'Tefo e felletseng (M)', rate: 'Sekhahla', withheld: 'Lekhetho le khaotsoeng',
    addPayee: 'Kenya tefo', remove: 'Tlosa', choose: 'Khetha…', whtPayable: 'Lekhetho le khaotsoeng le lokelang ho lefuoa', totalGross: 'Kakaretso ea litefo',
    turnover: 'Thekiso', other: 'Chelete e ’ngoe e kenang', cos: 'Litšenyehelo tsa thekiso', opex: 'Litšenyehelo tsa ts’ebetso', allow: 'Liphokotso tsa thepa ea motheo', manuf: 'Chelete ea tlhahiso e tšoanelehang (sekhahla sa 10%)',
    prov: 'Lekhetho la nakoana le seng le lefiloe', taxable: 'Chelete e lefisoang lekhetho', citRate: 'Sekhahla sa lekhetho', taxDue: 'Lekhetho la selemo', citPayable: 'Lekhetho le lokelang ho lefuoa', citRefund: 'Le lefiloeng ho feta (mokoloto)',
    rateNote: 'Likhahla ke tsa mohlala. Li netefatse khahlanong le Molao oa Lekhetho la Chelete.',
    nilText: 'Poleloana ea lefeela e bolella RSL hore ho ne ho se letho la ho phatlalatsa nakong ena.',
    declare: 'Ke phatlalatsa hore lintlha tse poleloaneng ena ke ’nete, li nepahetse ebile li feletse.', cancel: 'Hlakola', submitting: 'Re romela…',
    confirm: 'Romela poleloana', doneTitle: 'Poleloana e faetsoe', doneText: 'Poleloana ea hau e amohetsoe.', payNow: 'Lefa joale', backToList: 'Khutlela ho E-File', nothing: 'Ha ho letho la ho lefa',
    required: 'Tlatsa libaka tse tšoailoeng pele.',
  },
}
type TT = typeof T.en

const actionBtn = 'inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold uppercase tracking-wide transition disabled:cursor-not-allowed disabled:opacity-40'
const inp = 'mt-1 w-full rounded-md border border-line bg-white px-2.5 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand disabled:bg-paper'
const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(/[\s,]/g, '')))
const PAY_TAX: Record<string, string> = { PAYE: 'PAYE', WHT: 'Withholding Tax', CIT: 'Income Tax' }

export default function OtherReturn() {
  const { tax = '', period = '' } = useParams()
  const t = useT(T)
  const data = useAsync<Data>(() => api(`/portal/returns/${tax}/${period}`), [tax, period])
  const [amending, setAmending] = useState(false)
  const [paye, setPaye] = useState({ employees: '', gross: '', deducted: '' })
  const [rows, setRows] = useState<WhtRow[]>([])
  const [cit, setCit] = useState({ turnover: '', other: '0', cos: '', opex: '', allow: '0', manuf: false, prov: '0' })
  const [confirm, setConfirm] = useState<null | 'submit' | 'nil'>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [hint, setHint] = useState('')
  const d = data.data
  const editing = !!d && (d.status === 'UNFILED' || amending)

  // load what was filed into the form (for viewing, or as the starting point of an amendment)
  useEffect(() => {
    const f = d?.filing?.data
    if (!f || d?.filing?.nil) return
    if (tax === 'PAYE') setPaye({ employees: String(f.employees ?? ''), gross: String(f.gross_remuneration ?? ''), deducted: String(f.paye_deducted ?? '') })
    if (tax === 'WHT') setRows((f.rows ?? []).map(r => ({ key: crypto.randomUUID(), payee_name: r.payee_name, payee_tin: r.payee_tin, payment_type: r.payment_type, gross: String(r.gross_payment) })))
    if (tax === 'CIT') setCit({ turnover: String(f.turnover), other: String(f.other_income), cos: String(f.cost_of_sales), opex: String(f.operating_expenses), allow: String(f.capital_allowances), manuf: !!f.manufacturing, prov: String(f.provisional_tax_paid) })
  }, [d, tax])
  useEffect(() => { if (tax === 'WHT' && editing && rows.length === 0) setRows([{ key: crypto.randomUUID(), payee_name: '', payee_tin: '', payment_type: '', gross: '' }]) }, [tax, editing, rows.length])

  if (data.loading && !d) return <Spinner />
  if (data.error) return <><BackLink t={t} /><ErrorBox error={data.error} /></>
  if (!d) return <Spinner />
  const h = d.header
  const whtRate = (id: string) => d.wht_types.find(x => x.id === id)?.rate ?? 0

  // live calculation (the server recalculates on submit)
  let liability = 0, valid = false, body: object = {}
  if (tax === 'PAYE') {
    const e = num(paye.employees), g = num(paye.gross), p = num(paye.deducted)
    valid = Number.isInteger(e) && e >= 0 && g >= 0 && p >= 0 && p <= g && !(g > 0 && e === 0)
    liability = valid ? r2(p) : 0
    body = { paye: { employees: e, gross_remuneration: g, paye_deducted: p } }
  } else if (tax === 'WHT') {
    const ok = rows.length > 0 && rows.every(r => r.payee_name.trim() && r.payment_type && num(r.gross) > 0)
    liability = r2(rows.reduce((s, r) => s + (num(r.gross) > 0 ? r2(num(r.gross) * whtRate(r.payment_type)) : 0), 0))
    valid = ok
    body = { wht: { rows: rows.map(r => ({ payee_name: r.payee_name, payee_tin: r.payee_tin, payment_type: r.payment_type, gross_payment: num(r.gross) })) } }
  } else {
    const v = { turnover: num(cit.turnover), other: num(cit.other), cos: num(cit.cos), opex: num(cit.opex), allow: num(cit.allow), prov: num(cit.prov) }
    valid = Object.values(v).every(x => x >= 0)
    body = { cit: { turnover: v.turnover, other_income: v.other, cost_of_sales: v.cos, operating_expenses: v.opex, capital_allowances: v.allow, manufacturing: cit.manuf, provisional_tax_paid: v.prov } }
  }
  const taxable = tax === 'CIT' ? Math.max(0, (num(cit.turnover) || 0) + (num(cit.other) || 0) - (num(cit.cos) || 0) - (num(cit.opex) || 0) - (num(cit.allow) || 0)) : 0
  const citRate = cit.manuf ? d.cit_rates.manufacturing : d.cit_rates.standard
  const citTax = r2(taxable * citRate)
  if (tax === 'CIT') liability = r2(citTax - (num(cit.prov) || 0))
  const shownLiability = editing ? liability : (d.filing?.liability ?? 0)

  return (
    <>
      <div>
        <BackLink t={t} />
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold">
          {h.tax_type} <span className="text-lg text-muted num">{period}</span>
          <StatusPill status={amending ? 'UNFILED' : d.status} t={{ overdue: 'OVERDUE' }} />
        </h1>
      </div>

      <div className="no-print flex flex-wrap gap-2 rounded-xl border border-line bg-white p-2">
        {editing ? (
          <>
            <button className={`${actionBtn} bg-brand text-white hover:bg-brand-dark`} onClick={() => (valid ? setConfirm('submit') : setHint(t.required))}><Send size={14} />{t.submit}</button>
            <button className={`${actionBtn} bg-white text-brand ring-1 ring-brand/40 hover:bg-brand-soft`} onClick={() => setConfirm('nil')}><CheckCircle2 size={14} />{t.nil}</button>
            {amending && <button className={`${actionBtn} ml-auto text-muted hover:text-ink`} onClick={() => { setAmending(false); data.reload() }}><X size={14} />{t.cancelAmend}</button>}
            {hint && !valid && <span className="self-center px-2 text-xs text-audit">{hint}</span>}
          </>
        ) : (
          <>
            <button className={`${actionBtn} bg-brand text-white hover:bg-brand-dark`} onClick={() => setAmending(true)}><FilePenLine size={14} />{t.amend}</button>
            <button className={`${actionBtn} bg-white text-ink ring-1 ring-line hover:bg-paper`} onClick={() => window.print()}><Printer size={14} />{t.print}</button>
            <span className="ml-auto self-center px-2 text-xs text-muted">{t.receipt} <b className="num text-ink">{d.filing?.receipt ?? d.receipt}</b>{d.filing && <> · {t.filedOn} <span className="num">{d.filing.filed_at.slice(0, 10)}</span></>}</span>
          </>
        )}
      </div>

      <section className="grid gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
        <RO label={t.tin} value={<span className="num">{h.tin}</span>} />
        <RO label={t.legal} value={h.legal_name} wide />
        <RO label={t.phys} value={h.physical_address} />
        <RO label={t.postal} value={h.postal_address} />
        <RO label={t.district} value={h.district} />
        <RO label={t.period} value={<span className="num">{h.period_label}</span>} />
        <RO label={t.due} value={<span className="num">{h.due_date}</span>} />
        <RO label={t.version} value={<span className="num">{editing ? (d.status === 'FILED' ? h.version + 1 : 1) : h.version}</span>} />
      </section>

      {!editing && d.legacy && !d.filing && <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm">{t.legacy}</p>}
      {!editing && d.filing?.nil && <p className="rounded-lg bg-paper px-3 py-2 text-sm">{t.nilText}</p>}

      {(editing || (d.filing && !d.filing.nil)) && (
        <section className="rounded-xl border border-line bg-white p-4">
          {tax === 'PAYE' && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Fld label={`${t.employees} *`}><input className={inp} inputMode="numeric" disabled={!editing} value={paye.employees} onChange={e => setPaye({ ...paye, employees: e.target.value })} /></Fld>
              <Fld label={`${t.gross} *`}><input className={`${inp} num`} inputMode="decimal" disabled={!editing} value={paye.gross} onChange={e => setPaye({ ...paye, gross: e.target.value })} /></Fld>
              <Fld label={`${t.paye} *`}><input className={`${inp} num`} inputMode="decimal" disabled={!editing} value={paye.deducted} onChange={e => setPaye({ ...paye, deducted: e.target.value })} /></Fld>
            </div>
          )}
          {tax === 'WHT' && (
            <div>
              <h2 className="text-sm font-semibold">{t.payees}</h2>
              <div className="mt-2 space-y-2">
                {rows.map((r, i) => (
                  <div key={r.key} className="grid gap-2 rounded-lg bg-paper p-2 sm:grid-cols-[1.4fr_1fr_1.6fr_1fr_auto] sm:items-end">
                    <Fld label={`${t.payee} *`}><input className={inp} disabled={!editing} maxLength={160} value={r.payee_name} onChange={e => setRows(rs => rs.map((x, j) => (j === i ? { ...x, payee_name: e.target.value } : x)))} /></Fld>
                    <Fld label={t.payeeTin}><input className={`${inp} num`} disabled={!editing} maxLength={16} value={r.payee_tin} onChange={e => setRows(rs => rs.map((x, j) => (j === i ? { ...x, payee_tin: e.target.value } : x)))} /></Fld>
                    <Fld label={`${t.ptype} *`}>
                      <select className={inp} disabled={!editing} value={r.payment_type} onChange={e => setRows(rs => rs.map((x, j) => (j === i ? { ...x, payment_type: e.target.value } : x)))}>
                        <option value="">{t.choose}</option>{d.wht_types.map(w => <option key={w.id} value={w.id}>{w.label} ({Math.round(w.rate * 100)}%)</option>)}
                      </select>
                    </Fld>
                    <Fld label={`${t.grossPay} *`}><input className={`${inp} num`} inputMode="decimal" disabled={!editing} value={r.gross} onChange={e => setRows(rs => rs.map((x, j) => (j === i ? { ...x, gross: e.target.value } : x)))} /></Fld>
                    <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-end">
                      <span className="text-xs text-muted">{t.withheld} <b className="num text-ink">{money(num(r.gross) > 0 ? r2(num(r.gross) * whtRate(r.payment_type)) : 0)}</b></span>
                      {editing && <button aria-label={t.remove} disabled={rows.length === 1} onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} className="rounded p-1.5 text-muted hover:bg-white hover:text-audit disabled:opacity-30"><Trash2 size={15} /></button>}
                    </div>
                  </div>
                ))}
              </div>
              {editing && <button onClick={() => setRows(rs => [...rs, { key: crypto.randomUUID(), payee_name: '', payee_tin: '', payment_type: '', gross: '' }])} className={`${actionBtn} mt-2 bg-white text-brand ring-1 ring-line hover:bg-brand-soft`}><Plus size={14} />{t.addPayee}</button>}
              <p className="mt-3 text-xs text-review">{t.rateNote}</p>
            </div>
          )}
          {tax === 'CIT' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Fld label={`${t.turnover} *`}><input className={`${inp} num`} inputMode="decimal" disabled={!editing} value={cit.turnover} onChange={e => setCit({ ...cit, turnover: e.target.value })} /></Fld>
              <Fld label={t.other}><input className={`${inp} num`} inputMode="decimal" disabled={!editing} value={cit.other} onChange={e => setCit({ ...cit, other: e.target.value })} /></Fld>
              <Fld label={`${t.cos} *`}><input className={`${inp} num`} inputMode="decimal" disabled={!editing} value={cit.cos} onChange={e => setCit({ ...cit, cos: e.target.value })} /></Fld>
              <Fld label={`${t.opex} *`}><input className={`${inp} num`} inputMode="decimal" disabled={!editing} value={cit.opex} onChange={e => setCit({ ...cit, opex: e.target.value })} /></Fld>
              <Fld label={t.allow}><input className={`${inp} num`} inputMode="decimal" disabled={!editing} value={cit.allow} onChange={e => setCit({ ...cit, allow: e.target.value })} /></Fld>
              <Fld label={t.prov}><input className={`${inp} num`} inputMode="decimal" disabled={!editing} value={cit.prov} onChange={e => setCit({ ...cit, prov: e.target.value })} /></Fld>
              <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-3"><input type="checkbox" disabled={!editing} checked={cit.manuf} onChange={e => setCit({ ...cit, manuf: e.target.checked })} />{t.manuf}</label>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg bg-paper p-3 text-sm sm:col-span-2 lg:col-span-3">
                <dt className="text-muted">{t.taxable}</dt><dd className="text-right num">{money(taxable)}</dd>
                <dt className="text-muted">{t.citRate}</dt><dd className="text-right num">{Math.round(citRate * 100)}%</dd>
                <dt className="text-muted">{t.taxDue}</dt><dd className="text-right num">{money(citTax)}</dd>
                <dt className="text-muted">{t.prov}</dt><dd className="text-right num">({money(num(cit.prov) || 0)})</dd>
              </dl>
              <p className="text-xs text-review sm:col-span-2 lg:col-span-3">{t.rateNote}</p>
            </div>
          )}
        </section>
      )}

      {(editing || d.filing) && (
        <div className={`flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-gradient-to-r px-5 py-4 text-white ${shownLiability < 0 ? 'from-fast to-[#0f6b3a]' : shownLiability > 0 ? 'from-brand to-brand-dark' : 'from-muted to-ink'}`}>
          <span className="text-sm font-medium uppercase tracking-wide text-white/85">
            {shownLiability < 0 ? t.citRefund : shownLiability > 0 ? (tax === 'PAYE' ? t.payePayable : tax === 'WHT' ? t.whtPayable : t.citPayable) : t.nothing}
          </span>
          <span className="text-3xl font-semibold num">M {money(Math.abs(shownLiability))}</span>
        </div>
      )}

      {confirm && (
        <Modal open onClose={() => setConfirm(null)} title={confirm === 'nil' ? t.nil : t.confirm}>
          <Confirm kind={confirm} tax={tax} period={period} body={body} liability={liability} t={t} onClose={() => setConfirm(null)}
            onDone={r => { setConfirm(null); setAmending(false); setResult(r); data.reload() }} />
        </Modal>
      )}
      {result && (
        <Modal open onClose={() => setResult(null)} title={t.doneTitle}>
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-lg bg-fast-soft p-3 text-fast">
              <CheckCircle2 size={22} className="mt-0.5 shrink-0" aria-hidden />
              <div><div className="font-semibold">{t.doneText}</div><div className="mt-0.5">{t.receipt} <b className="num text-ink">{result.receipt}</b></div></div>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              <dt className="text-muted">{t.taxType}</dt><dd>{h.tax_type}</dd>
              <dt className="text-muted">{t.period}</dt><dd className="num">{result.period}</dd>
              <dt className="text-muted">{t.version}</dt><dd className="num">{result.version}</dd>
              <dt className="font-semibold">{result.liability < 0 ? t.citRefund : t.payNow}</dt><dd className="num font-semibold">M {money(Math.abs(result.liability))}</dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              {result.liability > 0 && (
                <Link to={`/portal/payments?tax=${encodeURIComponent(PAY_TAX[tax])}&period=${tax === 'CIT' ? `${period.slice(2)}-03` : period}&amount=${result.liability}`}
                  className={`${actionBtn} bg-brand text-white hover:bg-brand-dark`}>{t.payNow}</Link>
              )}
              <Link to="/portal/returns" className={`${actionBtn} bg-white text-ink ring-1 ring-line hover:bg-paper`}>{t.backToList}</Link>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

function BackLink({ t }: { t: TT }) {
  return <Link to="/portal/returns" className="no-print inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ChevronLeft size={15} />{t.back}</Link>
}
function RO({ label, value, wide }: { label: string; value: ReactNode; wide?: boolean }) {
  return (
    <label className={`block ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      <span className="block min-h-[2.25rem] rounded-md border border-line bg-paper px-2.5 py-2 text-sm text-ink">{value}</span>
    </label>
  )
}
function Fld({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-xs font-medium text-muted">{label}{children}</label>
}

function Confirm({ kind, tax, period, body, liability, t, onClose, onDone }: {
  kind: 'submit' | 'nil'; tax: string; period: string; body: object; liability: number; t: TT; onClose: () => void; onDone: (r: Result) => void
}) {
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  async function go() {
    setBusy(true); setErr(null)
    try { onDone(await api<Result>(`/portal/returns/${tax}/${period}`, { method: 'POST', json: kind === 'nil' ? { nil: true } : body })) } catch (e) { setErr(e) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4 text-sm">
      {kind === 'nil' ? <p>{t.nilText}</p> : (
        <div className="flex items-baseline justify-between rounded-lg bg-paper p-3">
          <span className="text-muted">{liability < 0 ? t.citRefund : t.payNow}</span><span className="text-lg font-semibold num">M {money(Math.abs(liability))}</span>
        </div>
      )}
      <label className="flex items-start gap-2.5 rounded-lg border border-line p-3">
        <input type="checkbox" className="mt-0.5" checked={agree} onChange={e => setAgree(e.target.checked)} /><span>{t.declare}</span>
      </label>
      <ErrorBox error={err} />
      <div className="flex gap-2">
        <button disabled={!agree || busy} onClick={go} className={`${actionBtn} bg-brand text-white hover:bg-brand-dark`}><Send size={14} />{busy ? t.submitting : kind === 'nil' ? t.nil : t.submit}</button>
        <button onClick={onClose} className={`${actionBtn} bg-white text-ink ring-1 ring-line hover:bg-paper`}>{t.cancel}</button>
      </div>
    </div>
  )
}
