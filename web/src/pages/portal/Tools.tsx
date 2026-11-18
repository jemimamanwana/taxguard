import { useState } from 'react'
import { useT } from '../../lib/i18n'
import { M } from '../../lib/format'
import { Card } from '../../components/ui'
import { Field, inputCls, PageTitle } from './fields'

// Sesotho labels: draft translations.
const T = {
  en: {
    title: 'Tax Tools & Resources', sub: 'Quick calculators. Results are estimates to help you plan, not an assessment.',
    vat: 'VAT calculator', amount: 'Amount (Maloti)', rate: 'VAT rate', mode: 'The amount I entered', excl: 'excludes VAT', incl: 'includes VAT',
    exclusive: 'Amount excluding VAT', vatAmt: 'VAT', inclusive: 'Amount including VAT',
    due: 'VAT due-date finder', period: 'Tax period', dueOn: 'Return and payment due by', daysLeft: 'days left', overdue: 'days overdue',
    late: 'Late-payment estimate', owed: 'Tax not paid on time', months: 'Months late', penalty: 'Penalty rate (%, once)', interest: 'Interest rate (% per month)',
    lateNote: 'Placeholder rates for the demo. Replace them with the official RSL rates before relying on this.',
    pen: 'Penalty', int: 'Interest', total: 'Total to pay',
  },
  st: {
    title: 'Lisebelisoa tsa Lekhetho', sub: 'Lisebali tse potlakileng. Liphetho ke likhakanyo tsa ho u thusa ho rera, eseng tekanyo ea lekhetho.',
    vat: 'Sebali sa VAT', amount: 'Chelete (Maloti)', rate: 'Sekhahla sa VAT', mode: 'Chelete eo ke e kentseng', excl: 'ha e kenyelletse VAT', incl: 'e kenyelletsa VAT',
    exclusive: 'Chelete ntle le VAT', vatAmt: 'VAT', inclusive: 'Chelete le VAT',
    due: 'Fumana letsatsi la ho lefa VAT', period: 'Nako ea lekhetho', dueOn: 'Poleloana le tefo li lokela ho fihla ka', daysLeft: 'matsatsi a setseng', overdue: 'matsatsi a fetileng',
    late: 'Khakanyo ea tefo e liehileng', owed: 'Lekhetho le sa lefuoang ka nako', months: 'Likhoeli tse liehileng', penalty: 'Sekhahla sa kotlo (%, hang)', interest: 'Tsoala (% ka khoeli)',
    lateNote: 'Likhahla tsa mohlala. Li nkele sebaka ka likhahla tsa semmuso tsa RSL pele u itšetleha ka tsona.',
    pen: 'Kotlo', int: 'Tsoala', total: 'Kakaretso e lokelang ho lefuoa',
  },
}

const r2 = (x: number) => Math.round(x * 100) / 100

export default function Tools() {
  const t = useT(T)
  return (
    <>
      <PageTitle title={t.title} sub={t.sub} />
      <div className="grid gap-4 lg:grid-cols-2">
        <VatCalc t={t} />
        <DueDate t={t} />
        <LateEstimate t={t} />
      </div>
    </>
  )
}

function Result({ rows }: { rows: [string, string, boolean?][] }) {
  return (
    <dl className="mt-3 divide-y divide-line rounded-lg bg-paper text-sm" aria-live="polite">
      {rows.map(([k, v, strong]) => (
        <div key={k} className="flex justify-between gap-3 px-3 py-2">
          <dt className="text-muted">{k}</dt><dd className={`num ${strong ? 'font-semibold text-brand' : ''}`}>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function VatCalc({ t }: { t: typeof T.en }) {
  const [amount, setAmount] = useState('1000')
  const [rate, setRate] = useState(0.15)
  const [incl, setIncl] = useState(false)
  const a = Number(amount) || 0
  const ex = incl ? r2(a / (1 + rate)) : r2(a)
  const vat = incl ? r2(a - ex) : r2(a * rate)
  return (
    <Card title={t.vat}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t.amount}><input className={`${inputCls} num`} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></Field>
        <Field label={t.rate}>
          <select className={inputCls} value={rate} onChange={e => setRate(Number(e.target.value))}>
            {[0.15, 0.10, 0.09, 0].map(r => <option key={r} value={r}>{r * 100}%</option>)}
          </select>
        </Field>
        <Field label={t.mode} className="col-span-2">
          <select className={inputCls} value={incl ? 'incl' : 'excl'} onChange={e => setIncl(e.target.value === 'incl')}>
            <option value="excl">{t.excl}</option><option value="incl">{t.incl}</option>
          </select>
        </Field>
      </div>
      <Result rows={[[t.exclusive, M(ex, 2)], [t.vatAmt, M(vat, 2)], [t.inclusive, M(r2(ex + vat), 2), true]]} />
    </Card>
  )
}

function DueDate({ t }: { t: typeof T.en }) {
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7))
  const ok = /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
  // ASSUMPTION: VAT return and payment are due on the 20th of the month after the period.
  const [y, m] = period.split('-').map(Number)
  const due = ok ? new Date(Date.UTC(y, m, 20)) : null
  const today = new Date(); const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const days = due ? Math.round((due.getTime() - todayUtc) / 86_400_000) : 0
  return (
    <Card title={t.due}>
      <Field label={t.period}><input type="month" className={inputCls} value={period} onChange={e => setPeriod(e.target.value)} /></Field>
      {due && <Result rows={[[t.dueOn, due.toISOString().slice(0, 10), true], [days >= 0 ? t.daysLeft : t.overdue, String(Math.abs(days))]]} />}
    </Card>
  )
}

function LateEstimate({ t }: { t: typeof T.en }) {
  const [owed, setOwed] = useState('10000')
  const [months, setMonths] = useState('3')
  // ASSUMPTION: placeholder penalty/interest rates for the demo, editable by the user.
  const [penalty, setPenalty] = useState('10')
  const [interest, setInterest] = useState('1.5')
  const o = Math.max(0, Number(owed) || 0), mo = Math.max(0, Math.floor(Number(months) || 0))
  const pen = mo > 0 ? r2(o * (Number(penalty) || 0) / 100) : 0
  const int = r2(o * (Number(interest) || 0) / 100 * mo)
  return (
    <Card title={t.late} className="lg:col-span-2">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Field label={t.owed}><input className={`${inputCls} num`} inputMode="decimal" value={owed} onChange={e => setOwed(e.target.value)} /></Field>
        <Field label={t.months}><input className={`${inputCls} num`} inputMode="numeric" value={months} onChange={e => setMonths(e.target.value)} /></Field>
        <Field label={t.penalty}><input className={`${inputCls} num`} inputMode="decimal" value={penalty} onChange={e => setPenalty(e.target.value)} /></Field>
        <Field label={t.interest}><input className={`${inputCls} num`} inputMode="decimal" value={interest} onChange={e => setInterest(e.target.value)} /></Field>
      </div>
      <p className="mt-2 text-xs text-review">{t.lateNote}</p>
      <Result rows={[[t.pen, M(pen, 2)], [t.int, M(int, 2)], [t.total, M(r2(o + pen + int), 2), true]]} />
    </Card>
  )
}
