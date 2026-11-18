import { useState } from 'react'
import { api } from '../lib/api'
import { M } from '../lib/format'
import { Btn, Card, ErrorBox, Spinner, useAsync } from '../components/ui'
import { RequestItem, type Req } from './portal/Requests'
import { inputCls } from './portal/fields'

const FILTERS = [['received', 'New'], ['in_progress', 'In progress'], ['resolved', 'Resolved'], ['all', 'All']] as const

/** Officer inbox for taxpayer enquiries, complaints, objections and appeals, plus an e-invoice checker. */
export default function TaxpayerRequests() {
  const [status, setStatus] = useState<string>('received')
  const data = useAsync<{ requests: Req[] }>(() => api(`/services/requests?status=${status}`), [status])
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Taxpayer requests</h1>
        <p className="text-sm text-muted">Enquiries, complaints, objections and appeals sent from the taxpayer portal. Your reply is shown to the taxpayer.</p>
      </div>
      <div role="tablist" className="inline-flex rounded-lg ring-1 ring-line bg-white p-0.5">
        {FILTERS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={status === k} onClick={() => setStatus(k)}
            className={`px-3 py-1.5 rounded-md text-sm font-medium ${status === k ? 'bg-brand text-white' : 'text-ink hover:bg-paper'}`}>{label}</button>
        ))}
      </div>
      {data.loading && !data.data ? <Spinner /> : <ErrorBox error={data.error} />}
      {data.data && (
        data.data.requests.length === 0 ? <Card><p className="text-sm text-muted">No requests here.</p></Card> : (
          <ul className="space-y-3">
            {data.data.requests.map(r => (
              <RequestItem key={r.ref} r={r}><ReplyBox r={r} onDone={data.reload} /></RequestItem>
            ))}
          </ul>
        )
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <VerifyInvoice />
        <VerifyClearance />
      </div>
    </div>
  )
}

function ReplyBox({ r, onDone }: { r: Req; onDone: () => void }) {
  const decision = r.kind === 'objection' || r.kind === 'appeal'
  const [reply, setReply] = useState('')
  const [outcome, setOutcome] = useState('')
  const [err, setErr] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  if (r.status === 'resolved') return null

  async function send(st: 'in_progress' | 'resolved') {
    setErr(null); setBusy(true)
    try {
      await api(`/services/requests/${r.id}/reply`, { method: 'POST', json: { status: st, reply, outcome: decision && st === 'resolved' ? outcome || null : null } })
      setReply(''); onDone()
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3">
      <label className="block text-xs font-medium text-muted">Reply to taxpayer
        <textarea className={`${inputCls} min-h-20`} value={reply} maxLength={4000} onChange={e => setReply(e.target.value)} />
      </label>
      {decision && (
        <label className="block text-xs font-medium text-muted">Outcome (needed to resolve)
          <select className={inputCls} value={outcome} onChange={e => setOutcome(e.target.value)}>
            <option value="">Choose…</option><option value="allowed">Allowed</option><option value="partly_allowed">Partly allowed</option><option value="disallowed">Disallowed</option>
          </select>
        </label>
      )}
      <ErrorBox error={err} />
      <div className="flex flex-wrap gap-2">
        <Btn tone="ghost" disabled={busy || reply.trim().length < 5} onClick={() => send('in_progress')}>Reply, keep open</Btn>
        <Btn disabled={busy || reply.trim().length < 5 || (decision && !outcome)} onClick={() => send('resolved')}>Reply and resolve</Btn>
      </div>
    </div>
  )
}

function VerifyClearance() {
  const [number, setNumber] = useState('')
  const [code, setCode] = useState('')
  const [res, setRes] = useState<{ valid: boolean; expired?: boolean; name?: string; tin?: string; valid_until?: string; purpose?: string } | null>(null)
  const [err, setErr] = useState<unknown>(null)
  async function check() {
    setErr(null); setRes(null)
    try { setRes(await api(`/services/clearance/verify?number=${encodeURIComponent(number.trim())}&code=${encodeURIComponent(code.trim())}`)) } catch (e) { setErr(e) }
  }
  return (
    <Card title="Check a tax clearance certificate">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="block text-xs font-medium text-muted">Certificate number<input className={`${inputCls} num`} value={number} onChange={e => setNumber(e.target.value)} placeholder="TCC-…" /></label>
        <label className="block text-xs font-medium text-muted">Verification code<input className={`${inputCls} font-mono uppercase`} value={code} onChange={e => setCode(e.target.value)} /></label>
        <Btn onClick={check} disabled={!number.trim() || !code.trim()}>Check</Btn>
      </div>
      <div className="mt-2"><ErrorBox error={err} /></div>
      {res && (
        <div role="status" className={`mt-2 rounded-lg px-3 py-2 text-sm ${res.valid ? 'bg-fast-soft text-fast' : res.expired ? 'bg-review-soft text-review' : 'bg-audit-soft text-audit'}`}>
          {res.valid ? `Genuine and valid · ${res.name} (${res.tin}) · until ${res.valid_until} · ${res.purpose}`
            : res.expired ? `Genuine but expired on ${res.valid_until} · ${res.name}` : 'Not valid: the number and code do not match a certificate RSL issued.'}
        </div>
      )}
    </Card>
  )
}

function VerifyInvoice() {
  const [number, setNumber] = useState('')
  const [code, setCode] = useState('')
  const [res, setRes] = useState<{ valid: boolean; status: string | null; total: number | null; issue_date: string | null } | null>(null)
  const [err, setErr] = useState<unknown>(null)
  async function check() {
    setErr(null); setRes(null)
    try { setRes(await api(`/services/einvoices/verify?number=${encodeURIComponent(number.trim())}&code=${encodeURIComponent(code.trim())}`)) } catch (e) { setErr(e) }
  }
  return (
    <Card title="Check a Lekuka e-invoice">
      <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
        <label className="block text-xs font-medium text-muted">Invoice number<input className={`${inputCls} num`} value={number} onChange={e => setNumber(e.target.value)} placeholder="LKK-…" /></label>
        <label className="block text-xs font-medium text-muted">Verification code<input className={`${inputCls} font-mono uppercase`} value={code} onChange={e => setCode(e.target.value)} /></label>
        <Btn onClick={check} disabled={!number.trim() || !code.trim()}>Check</Btn>
      </div>
      <div className="mt-2"><ErrorBox error={err} /></div>
      {res && (
        <div role="status" className={`mt-2 rounded-lg px-3 py-2 text-sm ${res.valid ? (res.status === 'cancelled' ? 'bg-review-soft text-review' : 'bg-fast-soft text-fast') : 'bg-audit-soft text-audit'}`}>
          {res.valid ? `Genuine invoice · ${res.status} · issued ${res.issue_date} · total ${M(res.total, 2)}` : 'Not valid: the number and code do not match an issued invoice.'}
        </div>
      )}
    </Card>
  )
}
