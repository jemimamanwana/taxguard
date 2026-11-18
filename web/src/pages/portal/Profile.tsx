import { useState } from 'react'
import { useT } from '../../lib/i18n'
import { api } from '../../lib/api'
import { Btn, Card, ErrorBox, Spinner, useAsync } from '../../components/ui'
import { Field, inputCls, PageTitle, Success } from './fields'
import { RequestItem, type Req } from './Requests'

type Profile = {
  tin: string; legal_name: string; sector: string; size: string; registration_date: string; district: string
  physical_address: string; postal_address: string; vat_number: string; phone: string; email: string
  bank: { bank: string; account_name: string; account: string }; tax_types: { code: string; name: string; frequency: string }[]
}

const FIELDS = ['Physical address', 'Postal address', 'Telephone number', 'Email address', 'Refund bank account', 'Trading name', 'Business activity', 'Other']

// Sesotho: draft translations - native-speaker review needed.
const T = {
  en: {
    title: 'Profile and registration', sub: 'Your details as registered with RSL. To change something, send an amendment request; an officer checks it before your record is updated.',
    details: 'Registration details', contact: 'Contact details', bank: 'Refund bank account', taxes: 'Registered tax types',
    tin: 'TIN', name: 'Legal name', sector: 'Business activity', size: 'Size', reg: 'Registered on', district: 'District', phys: 'Physical address', postal: 'Postal address', vat: 'VAT number',
    phone: 'Telephone', email: 'Email', bankName: 'Bank', accName: 'Account name', acc: 'Account number', monthly: 'monthly', annual: 'annual',
    amend: 'Request an amendment', field: 'What needs to change?', newValue: 'New details', reason: 'Reason for the change (optional)', send: 'Send request',
    sent: 'Request sent. Your reference is', mine: 'My amendment requests', none: 'No amendment requests yet.', bankNote: 'For your security, only the last 4 digits of the account are shown.',
  },
  st: {
    title: 'Profaele le ngoliso', sub: 'Lintlha tsa hau joalo ka ha li ngolisitsoe RSL. Ho fetola ho hong, romela kopo ea phetoho; ofisiri e e hlahloba pele rekoto ea hau e nchafatsoa.',
    details: 'Lintlha tsa ngoliso', contact: 'Lintlha tsa ho ikopanya', bank: 'Akhaonte ea banka ea litefo', taxes: 'Mefuta ea lekhetho e ngolisitsoeng',
    tin: 'TIN', name: 'Lebitso la molao', sector: 'Mosebetsi oa khoebo', size: 'Boholo', reg: 'E ngolisitsoe ka', district: 'Setereke', phys: 'Aterese ea sebaka', postal: 'Aterese ea poso', vat: 'Nomoro ea VAT',
    phone: 'Mohala', email: 'Imeile', bankName: 'Banka', accName: 'Lebitso la akhaonte', acc: 'Nomoro ea akhaonte', monthly: 'khoeli le khoeli', annual: 'selemo le selemo',
    amend: 'Kopa phetoho', field: 'Ke eng e lokelang ho fetoha?', newValue: 'Lintlha tse ncha', reason: 'Lebaka la phetoho (ha ho hlokahale)', send: 'Romela kopo',
    sent: 'Kopo e rometsoe. Nomoro ea hau ke', mine: 'Likopo tsa ka tsa phetoho', none: 'Ha ho likopo tsa phetoho hajoale.', bankNote: 'Bakeng sa ts’ireletso ea hau, ho bontšoa linomoro tse 4 tsa ho qetela feela.',
  },
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="grid grid-cols-[9rem_1fr] gap-2 py-1.5 text-sm"><dt className="text-muted">{label}</dt><dd className="min-w-0 break-words">{value}</dd></div>
}

export default function ProfilePage() {
  const t = useT(T)
  const p = useAsync<Profile>(() => api('/portal/profile'), [])
  const reqs = useAsync<{ requests: Req[] }>(() => api('/portal/requests?kind=amendment'), [])
  const [form, setForm] = useState({ field: FIELDS[0], value: '', reason: '' })
  const [err, setErr] = useState<unknown>(null)
  const [sent, setSent] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const valid = form.value.trim().length >= 3

  async function send() {
    setErr(null); setSent(null); setBusy(true)
    try {
      const msg = `New ${form.field.toLowerCase()}: ${form.value.trim()}${form.reason.trim() ? `\nReason: ${form.reason.trim()}` : ''}`
      const r = await api<Req>('/portal/requests', { method: 'POST', json: { kind: 'amendment', category: form.field, subject: `Change of ${form.field.toLowerCase()}`, message: msg.length >= 10 ? msg : `${msg} (requested)` } })
      setSent(r.ref); setForm({ ...form, value: '', reason: '' }); reqs.reload()
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  const d = p.data
  return (
    <>
      <PageTitle title={t.title} sub={t.sub} />
      {p.loading && !d ? <Spinner /> : <ErrorBox error={p.error} />}
      {d && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={t.details}>
            <dl className="divide-y divide-line">
              <Row label={t.tin} value={d.tin} /><Row label={t.name} value={d.legal_name} /><Row label={t.vat} value={d.vat_number} />
              <Row label={t.sector} value={d.sector} /><Row label={t.size} value={d.size} /><Row label={t.reg} value={d.registration_date} /><Row label={t.district} value={d.district} />
            </dl>
          </Card>
          <div className="space-y-4">
            <Card title={t.contact}>
              <dl className="divide-y divide-line">
                <Row label={t.phys} value={d.physical_address} /><Row label={t.postal} value={d.postal_address} /><Row label={t.phone} value={d.phone} /><Row label={t.email} value={d.email} />
              </dl>
            </Card>
            <Card title={t.bank}>
              <dl className="divide-y divide-line"><Row label={t.bankName} value={d.bank.bank} /><Row label={t.accName} value={d.bank.account_name} /><Row label={t.acc} value={d.bank.account} /></dl>
              <p className="mt-2 text-xs text-muted">{t.bankNote}</p>
            </Card>
          </div>
          <Card title={t.taxes} className="lg:col-span-2">
            <ul className="flex flex-wrap gap-2">
              {d.tax_types.map(x => <li key={x.code} className="rounded-full bg-brand-soft px-3 py-1 text-sm text-brand">{x.name} <span className="text-xs text-muted">· {x.frequency === 'annual' ? t.annual : t.monthly}</span></li>)}
            </ul>
          </Card>
        </div>
      )}
      <Card title={t.amend}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t.field}><select className={inputCls} value={form.field} onChange={e => setForm({ ...form, field: e.target.value })}>{FIELDS.map(f => <option key={f}>{f}</option>)}</select></Field>
          <Field label={t.newValue}><input className={inputCls} maxLength={300} value={form.value} onChange={e => setForm({ ...form, value: e.target.value })} /></Field>
          <Field label={t.reason} className="sm:col-span-2"><textarea className={`${inputCls} min-h-20`} maxLength={1000} value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} /></Field>
        </div>
        <div className="mt-3 space-y-2">
          <ErrorBox error={err} />
          {sent && <Success>{t.sent} <b className="num">{sent}</b></Success>}
          <Btn onClick={send} disabled={!valid || busy}>{t.send}</Btn>
        </div>
      </Card>
      <Card title={t.mine}>
        {reqs.data && (reqs.data.requests.length === 0 ? <p className="text-sm text-muted">{t.none}</p> : <ul className="space-y-3">{reqs.data.requests.map(r => <RequestItem key={r.ref} r={r} />)}</ul>)}
      </Card>
    </>
  )
}
