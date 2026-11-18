import { useState, type ReactNode } from 'react'
import { MessageSquareReply } from 'lucide-react'
import { useLang, useT } from '../../lib/i18n'
import { api } from '../../lib/api'
import { M } from '../../lib/format'
import { Btn, Card, Chip, ErrorBox, Spinner, useAsync } from '../../components/ui'
import { Field, inputCls, PageTitle, Success } from './fields'
import { OUTCOME_LABEL, STATUS_LABEL } from './services'

export type Req = {
  id: number; ref: string; kind: string; category: string; subject: string; message: string; claim_id: number | null
  parent_ref: string | null; status: string; outcome: string | null; reply: string | null; replied_by: string | null
  created_at: string; updated_at: string; tin?: string; taxpayer?: string
}
type Claim = { claim_id: number; period: string; status: string; refund_claimed: number }

const CATEGORIES = ['VAT', 'Income Tax', 'PAYE', 'Customs', 'Registration', 'Refunds', 'e-Filing / portal', 'Other']

// Sesotho labels: draft translations.
const T = {
  en: {
    enqTitle: 'Enquiries & Complaints', enqSub: 'Ask RSL a question or lodge a complaint. You get a reference number and the reply appears here.',
    objTitle: 'Objections & Appeals', objSub: 'Disagree with a decision on your refund claim? Lodge an objection. If RSL’s decision on the objection still seems wrong, you can appeal.',
    new: 'New', type: 'Type', enquiry: 'Enquiry', complaint: 'Complaint', objection: 'Objection', appeal: 'Appeal', amendment: 'Amendment',
    category: 'Topic', subject: 'Subject', message: 'Details', grounds: 'Grounds (why the decision is wrong, with the facts)',
    claim: 'Claim you are objecting to', pickClaim: 'Choose a claim…', parent: 'Objection you are appealing', pickObj: 'Choose a decided objection…',
    noDecided: 'You can appeal once RSL has decided one of your objections.',
    send: 'Submit', sent: 'Submitted. Your reference is', mine: 'My requests', none: 'Nothing submitted yet.',
    reply: 'Reply from RSL', outcome: 'Outcome', waiting: 'Waiting for an officer to reply.', min: 'At least 10 characters',
  },
  st: {
    enqTitle: 'Lipotso le Litletlebo', enqSub: 'Botsa RSL potso kapa u tletlebe. U tla fumana nomoro ’me karabo e tla hlaha mona.',
    objTitle: 'Likhanyetso le Boipiletso', objSub: 'Ha u lumellane le qeto ka kopo ea hau? Kenya khanyetso. Haeba qeto ea khanyetso e ntse e bonahala e fosahetse, u ka ipiletsa.',
    new: 'E ncha', type: 'Mofuta', enquiry: 'Potso', complaint: 'Tletlebo', objection: 'Khanyetso', appeal: 'Boipiletso', amendment: 'Phetoho',
    category: 'Sehlooho', subject: 'Taba', message: 'Lintlha', grounds: 'Mabaka (hobaneng qeto e fosahetse, le lintlha)',
    claim: 'Kopo eo u e hanyetsang', pickClaim: 'Khetha kopo…', parent: 'Khanyetso eo u ipiletsang ka eona', pickObj: 'Khetha khanyetso e entsoeng qeto…',
    noDecided: 'U ka ipiletsa ha RSL e se e entse qeto ka e ’ngoe ea likhanyetso tsa hau.',
    send: 'Romela', sent: 'E rometsoe. Nomoro ea hau ke', mine: 'Likopo tsa ka', none: 'Ha ho letho le rometsoeng.',
    reply: 'Karabo e tsoang RSL', outcome: 'Sephetho', waiting: 'Re emetse hore ofisiri e arabe.', min: 'Bonyane litlhaku tse 10',
  },
}

export default function Requests({ mode }: { mode: 'enquiries' | 'objections' }) {
  const t = useT(T)
  const { lang } = useLang()
  const kinds = mode === 'enquiries' ? ['enquiry', 'complaint'] as const : ['objection', 'appeal'] as const
  const data = useAsync<{ requests: Req[]; claims: Claim[] }>(() => api(`/portal/requests?kind=${kinds.join(',')}`), [mode])
  const [form, setForm] = useState({ kind: kinds[0] as string, category: mode === 'enquiries' ? 'VAT' : 'Refunds', subject: '', message: '', claim_id: '', parent_ref: '' })
  const [err, setErr] = useState<unknown>(null)
  const [sent, setSent] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const decidedObjections = (data.data?.requests ?? []).filter(r => r.kind === 'objection' && r.status === 'resolved')
  const needsClaim = form.kind === 'objection'
  const needsParent = form.kind === 'appeal'
  const valid = form.subject.trim().length >= 3 && form.message.trim().length >= 10 && (!needsClaim || form.claim_id) && (!needsParent || form.parent_ref)

  async function send() {
    setErr(null); setSent(null); setBusy(true)
    try {
      const parent = decidedObjections.find(o => o.ref === form.parent_ref)
      const r = await api<Req>('/portal/requests', {
        method: 'POST',
        json: {
          kind: form.kind, category: form.category, subject: form.subject, message: form.message,
          claim_id: needsClaim ? Number(form.claim_id) : needsParent ? parent?.claim_id ?? null : null,
          parent_ref: needsParent ? form.parent_ref : null,
        },
      })
      setSent(r.ref); setForm(f => ({ ...f, subject: '', message: '', claim_id: '', parent_ref: '' })); data.reload()
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  const label = (k: string) => (t as Record<string, string>)[k] ?? k

  return (
    <>
      <PageTitle title={mode === 'enquiries' ? t.enqTitle : t.objTitle} sub={mode === 'enquiries' ? t.enqSub : t.objSub} />
      {data.loading && !data.data ? <Spinner /> : <ErrorBox error={data.error} />}
      {data.data && (
        <Card title={`${t.new} ${label(form.kind).toLowerCase()}`}>
          <div role="radiogroup" aria-label={t.type} className="inline-flex rounded-lg ring-1 ring-line p-0.5 mb-3">
            {kinds.map(k => (
              <button key={k} type="button" role="radio" aria-checked={form.kind === k} onClick={() => setForm({ ...form, kind: k })}
                className={`px-3 py-1.5 rounded-md text-sm font-medium ${form.kind === k ? 'bg-brand text-white' : 'text-ink hover:bg-paper'}`}>{label(k)}</button>
            ))}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {needsClaim && (
              <Field label={t.claim} className="sm:col-span-2">
                <select className={inputCls} value={form.claim_id} onChange={e => setForm({ ...form, claim_id: e.target.value })}>
                  <option value="">{t.pickClaim}</option>
                  {data.data.claims.map(c => <option key={c.claim_id} value={c.claim_id}>#{c.claim_id} · {c.period} · {M(c.refund_claimed)} · {c.status.replace('_', ' ')}</option>)}
                </select>
              </Field>
            )}
            {needsParent && (
              <Field label={t.parent} className="sm:col-span-2" hint={decidedObjections.length === 0 ? t.noDecided : undefined}>
                <select className={inputCls} value={form.parent_ref} onChange={e => setForm({ ...form, parent_ref: e.target.value })} disabled={decidedObjections.length === 0}>
                  <option value="">{t.pickObj}</option>
                  {decidedObjections.map(o => <option key={o.ref} value={o.ref}>{o.ref} · {o.subject} · {o.outcome ? OUTCOME_LABEL[o.outcome]?.[lang] : ''}</option>)}
                </select>
              </Field>
            )}
            <Field label={t.category}>
              <select className={inputCls} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map(c => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label={t.subject}><input className={inputCls} maxLength={160} value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} /></Field>
            <Field label={mode === 'objections' ? t.grounds : t.message} hint={t.min} className="sm:col-span-2">
              <textarea className={`${inputCls} min-h-28`} maxLength={4000} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} />
            </Field>
          </div>
          <div className="mt-3 space-y-2">
            <ErrorBox error={err} />
            {sent && <Success>{t.sent} <b className="num">{sent}</b></Success>}
            <Btn onClick={send} disabled={!valid || busy}>{t.send}</Btn>
          </div>
        </Card>
      )}
      {data.data && (
        <Card title={t.mine}>
          {data.data.requests.length === 0 ? <p className="text-sm text-muted">{t.none}</p> : (
            <ul className="space-y-3">{data.data.requests.map(r => <RequestItem key={r.ref} r={r} />)}</ul>
          )}
        </Card>
      )}
    </>
  )
}

export function RequestItem({ r, children }: { r: Req; children?: ReactNode }) {
  const t = useT(T)
  const { lang } = useLang()
  const tone = r.status === 'resolved' ? 'good' : r.status === 'in_progress' ? 'warn' : 'neutral'
  return (
    <li className="rounded-lg border border-line bg-white p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <b className="num">{r.ref}</b>
        <Chip tone="brand">{(t as Record<string, string>)[r.kind] ?? r.kind}</Chip>
        <Chip tone={tone}>{STATUS_LABEL[r.status]?.[lang] ?? r.status}</Chip>
        {r.outcome && <Chip tone={r.outcome === 'disallowed' ? 'risk' : 'good'}>{t.outcome}: {OUTCOME_LABEL[r.outcome]?.[lang]}</Chip>}
        <span className="text-muted num">{r.created_at.slice(0, 10)}</span>
        {r.taxpayer && <span className="text-muted">· {r.taxpayer} ({r.tin})</span>}
      </div>
      <div className="mt-1 font-semibold">{r.subject}</div>
      <div className="text-xs text-muted">{r.category}{r.claim_id ? ` · claim #${r.claim_id}` : ''}{r.parent_ref ? ` · ${r.parent_ref}` : ''}</div>
      <p className="mt-1 text-sm whitespace-pre-line">{r.message}</p>
      {r.reply ? (
        <div className="mt-2 rounded-lg bg-brand-soft p-2 text-sm">
          <div className="font-medium flex items-center gap-1 text-brand"><MessageSquareReply size={15} aria-hidden />{t.reply}{r.replied_by ? ` · ${r.replied_by}` : ''}</div>
          <p className="whitespace-pre-line">{r.reply}</p>
        </div>
      ) : !children && <p className="mt-2 text-xs text-muted">{t.waiting}</p>}
      {children}
    </li>
  )
}
