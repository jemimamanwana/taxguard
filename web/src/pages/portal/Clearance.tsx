import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { BadgeCheck, CheckCircle2, Printer, XCircle } from 'lucide-react'
import { useT } from '../../lib/i18n'
import { api } from '../../lib/api'
import { Btn, Card, ErrorBox, Modal, Spinner, useAsync } from '../../components/ui'
import { Field, inputCls, PageTitle } from './fields'

type Check = { id: string; ok: boolean; title: string; detail: string; fix: { tax_type: string; period?: string; amount?: number }[] }
type Cert = { number: string; purpose: string; issued_on: string; valid_until: string; code: string; valid: boolean; tin: string; name: string }
type Data = { eligible: boolean; checks: Check[]; certificates: Cert[] }

const PURPOSES = ['Government tender', 'Trading licence renewal', 'Bank loan application', 'Work permit or immigration', 'Other']
const PAY_TAX: Record<string, string> = { VAT: 'VAT', PAYE: 'PAYE', WHT: 'Withholding Tax', CIT: 'Income Tax' }

// Sesotho: draft translations - native-speaker review needed.
const T = {
  en: {
    title: 'Tax clearance certificate', sub: 'RSL checks that all your returns are filed and nothing is overdue, then issues the certificate straight away.',
    checks: 'Compliance checks', ready: 'You meet all the conditions.', notReady: 'Fix the items marked below, then come back.', fileIt: 'File', payIt: 'Pay',
    request: 'Request certificate', purpose: 'What is it for?', issue: 'Issue certificate', mine: 'My certificates', none: 'No certificates yet.',
    view: 'View', valid: 'Valid', expired: 'Expired', until: 'Valid until', issued: 'Issued', number: 'Certificate number', code: 'Verification code', print: 'Print',
    certTitle: 'Tax Clearance Certificate', certBody: 'This certifies that the taxpayer named below has filed all tax returns due and has no overdue tax debt with Revenue Services Lesotho on the date of issue.',
    taxpayer: 'Taxpayer', tin: 'TIN', demo: 'PROTOTYPE – NOT A REAL CERTIFICATE',
  },
  st: {
    title: 'Setifikeiti sa tumello ea lekhetho', sub: 'RSL e hlahloba hore lipoleloana tsohle tsa hau li faetsoe ’me ha ho letho le fetileng nako, ebe e fana ka setifikeiti hang-hang.',
    checks: 'Litlhahlobo', ready: 'U fihlela maemo ohle.', notReady: 'Lokisa lintho tse tšoailoeng ka tlase, ebe u khutla.', fileIt: 'Faela', payIt: 'Lefa',
    request: 'Kopa setifikeiti', purpose: 'Ke sa eng?', issue: 'Fana ka setifikeiti', mine: 'Litifikeiti tsa ka', none: 'Ha ho litifikeiti hajoale.',
    view: 'Sheba', valid: 'Se sebetsa', expired: 'Se felile', until: 'Se sebetsa ho fihlela', issued: 'Se fanoe', number: 'Nomoro ea setifikeiti', code: 'Khoutu ea netefatso', print: 'Hatisa',
    certTitle: 'Setifikeiti sa Tumello ea Lekhetho', certBody: 'Sena se paka hore molefi ea boletsoeng ka tlase o faetse lipoleloana tsohle tsa lekhetho ’me ha a na sekoloto se fetileng nako ho Revenue Services Lesotho ka letsatsi la ho fanoa.',
    taxpayer: 'Molefi', tin: 'TIN', demo: 'MOHLALA – EASE SETIFIKEITI SA NNETE',
  },
}

export default function Clearance() {
  const t = useT(T)
  const data = useAsync<Data>(() => api('/portal/clearance'), [])
  const [purpose, setPurpose] = useState(PURPOSES[0])
  const [err, setErr] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<Cert | null>(null)
  const d = data.data

  async function issue() {
    setErr(null); setBusy(true)
    try { const c = await api<Cert>('/portal/clearance', { method: 'POST', json: { purpose } }); data.reload(); setView(c) } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  return (
    <>
      <PageTitle title={t.title} sub={t.sub} />
      {data.loading && !d ? <Spinner /> : <ErrorBox error={data.error} />}
      {d && (
        <>
          <Card title={t.checks}>
            <p className={`mb-3 text-sm font-medium ${d.eligible ? 'text-fast' : 'text-review'}`}>{d.eligible ? t.ready : t.notReady}</p>
            <ul className="space-y-3">
              {d.checks.map(c => (
                <li key={c.id} className="flex items-start gap-3">
                  {c.ok ? <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-fast" aria-label="passed" /> : <XCircle size={20} className="mt-0.5 shrink-0 text-audit" aria-label="not passed" />}
                  <div className="min-w-0">
                    <div className="font-medium">{c.title}</div>
                    <div className="text-sm text-muted">{c.detail}</div>
                    {!c.ok && c.fix.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {c.fix.map((f, i) => f.period
                          ? <Link key={i} to={f.tax_type === 'VAT' ? `/portal/returns/${f.period}` : `/portal/returns/${f.tax_type}/${f.period}`} className="rounded-md bg-brand-soft px-2 py-1 text-xs font-medium text-brand hover:underline">{t.fileIt} {f.tax_type} {f.period}</Link>
                          : <Link key={i} to={`/portal/payments?tax=${encodeURIComponent(PAY_TAX[f.tax_type])}&amount=${f.amount}`} className="rounded-md bg-brand-soft px-2 py-1 text-xs font-medium text-brand hover:underline">{t.payIt} {f.tax_type}</Link>)}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <Card title={t.request}>
            <div className="flex flex-wrap items-end gap-3">
              <Field label={t.purpose} className="min-w-[14rem] flex-1">
                <select className={inputCls} value={purpose} onChange={e => setPurpose(e.target.value)}>{PURPOSES.map(p => <option key={p}>{p}</option>)}</select>
              </Field>
              <Btn onClick={issue} disabled={!d.eligible || busy}><BadgeCheck size={16} />{t.issue}</Btn>
            </div>
            <div className="mt-2"><ErrorBox error={err} /></div>
          </Card>
          <Card title={t.mine} pad={false}>
            {d.certificates.length === 0 ? <p className="p-4 text-sm text-muted">{t.none}</p> : (
              <ul>
                {d.certificates.map(c => (
                  <li key={c.number} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5 last:border-0">
                    <div>
                      <div className="font-semibold num">{c.number} <span className={`ml-1 rounded px-1.5 py-0.5 text-[11px] font-bold ${c.valid ? 'bg-fast-soft text-fast' : 'bg-audit-soft text-audit'}`}>{c.valid ? t.valid : t.expired}</span></div>
                      <div className="text-xs text-muted">{c.purpose} · {t.until} <span className="num">{c.valid_until}</span></div>
                    </div>
                    <Btn tone="ghost" onClick={() => setView(c)}>{t.view}</Btn>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
      <Modal open={!!view} onClose={() => setView(null)} title={view?.number ?? ''}>
        {view && <Certificate c={view} t={t} />}
      </Modal>
    </>
  )
}

function Certificate({ c, t }: { c: Cert; t: typeof T.en }) {
  const [qr, setQr] = useState<string | null>(null)
  useEffect(() => { QRCode.toDataURL(`RSL-TCC|${c.number}|${c.code}`, { margin: 1, width: 120 }).then(setQr).catch(() => setQr(null)) }, [c])
  return (
    <div>
      <div className="print-full relative overflow-hidden rounded-xl border-2 border-brand p-5">
        <div aria-hidden className="absolute inset-x-0 top-0 flex h-1.5"><span className="flex-1 bg-flag-blue" /><span className="flex-1 bg-white" /><span className="flex-1 bg-leaf" /></div>
        <p className="text-center text-[11px] font-bold tracking-widest text-audit">{t.demo}</p>
        <h3 className="mt-2 text-center text-2xl font-semibold text-brand">{t.certTitle}</h3>
        <p className="mt-3 text-center text-sm leading-relaxed">{t.certBody}</p>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted">{t.taxpayer}</dt><dd className="font-semibold">{c.name}</dd>
          <dt className="text-muted">{t.tin}</dt><dd className="num">{c.tin}</dd>
          <dt className="text-muted">{t.number}</dt><dd className="num">{c.number}</dd>
          <dt className="text-muted">{t.purpose}</dt><dd>{c.purpose}</dd>
          <dt className="text-muted">{t.issued}</dt><dd className="num">{c.issued_on}</dd>
          <dt className="text-muted">{t.until}</dt><dd className="num font-semibold">{c.valid_until}</dd>
        </dl>
        <div className="mt-4 flex items-end justify-between gap-4">
          <div><div className="text-[11px] text-muted">{t.code}</div><div className="font-mono text-lg font-semibold tracking-wider">{c.code}</div></div>
          {qr && <img src={qr} alt={`${t.code} ${c.code}`} width={96} height={96} />}
        </div>
      </div>
      <div className="no-print mt-3"><Btn tone="ghost" onClick={() => window.print()}><Printer size={15} />{t.print}</Btn></div>
    </div>
  )
}
