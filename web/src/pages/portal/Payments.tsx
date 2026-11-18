import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useT } from '../../lib/i18n'
import { api } from '../../lib/api'
import { M } from '../../lib/format'
import { Btn, Card, ErrorBox, Spinner, useAsync } from '../../components/ui'
import { Field, inputCls, PageTitle, Success } from './fields'

const METHOD_LABEL: Record<string, string> = { bank_transfer: 'Bank transfer (EFT)', mpesa: 'M-Pesa', ecocash: 'EcoCash', card: 'Debit / credit card' }

// Sesotho labels: draft translations.
const T = {
  en: {
    title: 'e-Payments', sub: 'Pay a tax and get a payment reference number (PRN) straight away. Demo only: no money moves.',
    owed: 'What you owe RSL', overdueAmt: 'Overdue:', notYetDue: 'Not yet due', payThis: 'Pay this amount',
    make: 'Make a payment', taxType: 'Tax type', period: 'Tax period (YYYY-MM)', amount: 'Amount (Maloti)', method: 'Payment method',
    pay: 'Pay now', done: 'Payment received. Your reference is', history: 'Payment history', none: 'No payments yet.',
    ref: 'Reference', date: 'Date', cardNote: 'In the live service you would be sent to your bank’s secure page. This demo never asks for card details.',
  },
  st: {
    title: 'Litefo tsa elektroniki', sub: 'Lefa lekhetho ’me u fumane nomoro ea tefo (PRN) hang-hang. Ke mohlala feela: ha ho chelete e tsamaeang.',
    owed: 'Seo u se kolotang RSL', overdueAmt: 'E fetile nako:', notYetDue: 'Ha e so fihle nako', payThis: 'Lefa chelete ena',
    make: 'Etsa tefo', taxType: 'Mofuta oa lekhetho', period: 'Nako ea lekhetho (YYYY-MM)', amount: 'Chelete (Maloti)', method: 'Mokhoa oa ho lefa',
    pay: 'Lefa joale', done: 'Tefo e amohetsoe. Nomoro ea hau ke', history: 'Nalane ea litefo', none: 'Ha ho litefo hajoale.',
    ref: 'Nomoro', date: 'Letsatsi', cardNote: 'Tšebeletsong ea nnete u ne u tla romeloa leqepheng le sireletsehileng la banka ea hau. Mohlala ona ha o kope lintlha tsa karete.',
  },
}

type PayData = {
  payments: { ref: string; tax_type: string; period: string; amount: number; method: string; status: string; created_at: string }[]
  owed: { code: string; tax_type: string; name: string; amount: number; overdue: number }[]
  tax_types: string[]; methods: string[]
}

const thisPeriod = () => new Date().toISOString().slice(0, 7)

export default function Payments() {
  const t = useT(T)
  const data = useAsync<PayData>(() => api('/portal/payments'), [])
  const [qs] = useSearchParams()
  const [form, setForm] = useState({ tax_type: qs.get('tax') || 'VAT', period: qs.get('period') || thisPeriod(), amount: qs.get('amount') || '', method: 'bank_transfer' })
  const [err, setErr] = useState<unknown>(null)
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const amt = Number(form.amount)
  const valid = /^20\d{2}-(0[1-9]|1[0-2])$/.test(form.period) && amt > 0

  async function pay() {
    setErr(null); setDone(null); setBusy(true)
    try {
      const r = await api('/portal/payments', { method: 'POST', json: { ...form, amount: amt } })
      setDone(r.ref); setForm(f => ({ ...f, amount: '' })); data.reload()
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  const d = data.data
  return (
    <>
      <PageTitle title={t.title} sub={t.sub} />
      {data.loading && !d ? <Spinner /> : <ErrorBox error={data.error} />}
      {d && d.owed.length > 0 && (
        <div className="rounded-xl border border-line border-l-4 border-l-brand bg-white p-3">
          <div className="text-sm font-semibold">{t.owed}</div>
          <ul className="mt-2 divide-y divide-line">
            {d.owed.map(o => (
              <li key={o.code} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <div className="text-sm font-medium">{o.name}</div>
                  <div className={`text-xs ${o.overdue > 0 ? 'text-audit' : 'text-muted'}`}>{o.overdue > 0 ? `${t.overdueAmt} ${M(o.overdue, 2)}` : t.notYetDue}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold num text-brand">{M(o.amount, 2)}</span>
                  <Btn tone="ghost" onClick={() => setForm({ ...form, tax_type: o.tax_type, amount: String(o.amount) })}>{t.payThis}</Btn>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {d && (
        <Card title={t.make}>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={t.taxType}>
              <select className={inputCls} value={form.tax_type} onChange={e => setForm({ ...form, tax_type: e.target.value })}>
                {d.tax_types.map(x => <option key={x}>{x}</option>)}
              </select>
            </Field>
            <Field label={t.period}><input className={`${inputCls} num`} value={form.period} onChange={e => setForm({ ...form, period: e.target.value })} /></Field>
            <Field label={t.amount}><input className={`${inputCls} num`} inputMode="decimal" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} /></Field>
            <Field label={t.method} hint={form.method === 'card' ? t.cardNote : undefined}>
              <select className={inputCls} value={form.method} onChange={e => setForm({ ...form, method: e.target.value })}>
                {d.methods.map(x => <option key={x} value={x}>{METHOD_LABEL[x] ?? x}</option>)}
              </select>
            </Field>
          </div>
          <div className="mt-3 space-y-2">
            <ErrorBox error={err} />
            {done && <Success>{t.done} <b className="num">{done}</b></Success>}
            <Btn onClick={pay} disabled={!valid || busy}>{t.pay}{amt > 0 ? ` · ${M(amt, 2)}` : ''}</Btn>
          </div>
        </Card>
      )}
      {d && (
        <Card title={t.history} pad={false}>
          {d.payments.length === 0 ? <p className="p-4 text-sm text-muted">{t.none}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-paper text-xs text-muted text-left">
                  <tr><th className="px-3 py-2">{t.ref}</th><th className="px-3 py-2">{t.taxType}</th><th className="px-3 py-2">{t.period}</th><th className="px-3 py-2 text-right">{t.amount}</th><th className="px-3 py-2">{t.date}</th></tr>
                </thead>
                <tbody>
                  {d.payments.map(p => (
                    <tr key={p.ref} className="border-t border-line">
                      <td className="px-3 py-2 num font-medium whitespace-nowrap">{p.ref}</td>
                      <td className="px-3 py-2">{p.tax_type}<div className="text-[11px] text-muted">{METHOD_LABEL[p.method] ?? p.method}</div></td>
                      <td className="px-3 py-2 num">{p.period}</td>
                      <td className="px-3 py-2 num text-right whitespace-nowrap">{M(p.amount, 2)}</td>
                      <td className="px-3 py-2 num whitespace-nowrap">{p.created_at.slice(0, 10)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </>
  )
}
