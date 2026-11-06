import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Copy, FileWarning, Image as ImageIcon, Info, Network, Printer, ShieldAlert, XCircle } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../lib/api'
import { LANE_LABEL, M, Mshort, pct, period } from '../lib/format'
import { AuthImage, Btn, Card, Code, ErrorBox, LANE_COLOR, Modal, Spinner, VerdictTrack, useAsync } from '../components/ui'

type Reason = { code: string; title: string; detail: string; severity: number; bucket: string; points: number; evidence: any }

const GROUPS: { key: string; title: string; note: string }[] = [
  { key: 'evidence', title: 'Document evidence', note: 'Findings on the invoices themselves. Mitigating factors never offset these.' },
  { key: 'group', title: 'Group structure', note: 'Related-party and profitability findings.' },
  { key: 'pattern', title: 'Behaviour patterns', note: 'Signals that a documented business reason can explain.' },
]

const FR_LABEL: Record<string, { label: string; cls: string }> = {
  reviewed: { label: 'Reviewed', cls: 'text-fast' }, not_applicable: { label: 'Not applicable', cls: 'text-muted' },
  info_required: { label: 'Information required', cls: 'text-review' },
}

function FlagReviewCtl({ code, review, claimId, canReview, onDone }: { code: string; review?: any; claimId: number; canReview: boolean; onDone: (d: any) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [note, setNote] = useState('')
  const [err, setErr] = useState<unknown>(null)
  async function save() {
    setErr(null)
    try { onDone(await api(`/claims/${claimId}/flags`, { method: 'POST', json: { code, status: open, note } })); setOpen(null); setPicking(false); setNote('') } catch (e) { setErr(e) }
  }
  return (
    <div className="mt-2 no-print">
      {review && (
        <p className="text-xs"><span className={`font-semibold ${FR_LABEL[review.status].cls}`}>{FR_LABEL[review.status].label}</span>
          <span className="text-muted"> by {review.username}: {review.note}</span></p>
      )}
      {canReview && !open && !picking && (
        <button onClick={() => setPicking(true)} className="mt-1 text-xs text-faint hover:text-brand">{review ? 'Change review' : 'Review this flag'}</button>
      )}
      {picking && !open && (
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Review outcome">
          {Object.entries(FR_LABEL).map(([k, v]) => (
            <button key={k} onClick={() => setOpen(k)} className="rounded-md border border-line-strong px-2.5 py-1 text-xs hover:bg-paper">{v.label}</button>
          ))}
          <button onClick={() => setPicking(false)} className="px-2 py-1 text-xs text-faint hover:text-ink">Cancel</button>
        </div>
      )}
      {open && (
        <div className="mt-2 flex flex-wrap gap-2 items-center">
          <input autoFocus value={note} onChange={e => setNote(e.target.value)} placeholder={`Why is this ${FR_LABEL[open].label.toLowerCase()}?`}
            className="flex-1 min-w-56 rounded-lg border border-line-strong px-3 py-1.5 text-sm" />
          <Btn tone="quiet" className="py-1.5!" onClick={() => { setOpen(null); setPicking(false) }}>Cancel</Btn>
          <Btn className="py-1.5!" disabled={note.trim().length < 5} onClick={save}>Save</Btn>
          <ErrorBox error={err} />
        </div>
      )}
    </div>
  )
}

function ReasonItem({ r, max, children }: { r: Reason; max: number; children?: ReactNode }) {
  const offset = r.points < 0.5 && r.severity > 0
  return (
    <li className="flex gap-4 py-4 first:pt-0">
      <Code tone={offset ? 'muted' : 'ink'}>{r.code}</Code>
      <div className="flex-1 min-w-0">
        <div className={`font-medium ${offset ? 'text-muted' : ''}`}>{r.title}</div>
        <p className="text-sm text-muted mt-1 leading-relaxed">{r.detail}</p>
        {offset && <p className="text-xs text-fast mt-1">Explained by a mitigating factor, so it adds no points.</p>}
        {children}
      </div>
      <div className="w-16 shrink-0 text-right pt-0.5">
        <div className={`num text-sm font-semibold ${offset ? 'text-faint' : ''}`}>+{r.points.toFixed(0)}</div>
        <div className="h-1 bg-line rounded-full mt-2 overflow-hidden"><div className="h-full bg-ink/70" style={{ width: `${Math.min(100, (r.points / max) * 100)}%` }} /></div>
      </div>
    </li>
  )
}

function InvoiceStatus({ flags }: { flags: string[] }) {
  const s = 'inline-flex items-center gap-1.5 text-sm font-medium'
  if (flags.includes('DUP')) return <span className={`${s} text-audit`}><Copy size={15} />Duplicate</span>
  if (flags.includes('NOMATCH')) return <span className={`${s} text-audit`}><XCircle size={15} />Supplier did not declare</span>
  if (flags.includes('PREREG') || flags.includes('UNREG')) return <span className={`${s} text-audit`}><ShieldAlert size={15} />Supplier not registered</span>
  if (flags.includes('NOLIST')) return <span className={`${s} text-review`}><AlertTriangle size={15} />Not yet listed</span>
  if (flags.length) return <span className={`${s} text-review`}><FileWarning size={15} />Check figures</span>
  return <span className={`${s} text-fast`}><CheckCircle2 size={15} />Matches supplier</span>
}

const FLAG_ORDER = ['DUP', 'NOMATCH', 'PREREG', 'UNREG', 'ARITH', 'RATE', 'TIN', 'DATE', 'NOLIST']
const severity = (flags: string[]) => flags.reduce((m, f) => Math.max(m, FLAG_ORDER.length - FLAG_ORDER.indexOf(f)), 0)
/** Show the explanation that matches the most serious flag on the invoice. */
function mainMessage(iv: any): string {
  const top = FLAG_ORDER.find(f => iv.flags.includes(f))
  return iv.messages[iv.flags.indexOf(top)] ?? iv.messages[0]
}

const SEL = { fast: 'ring-fast bg-fast-soft', review: 'ring-review bg-review-soft', audit: 'ring-audit bg-audit-soft' }

function DecisionPanel({ c, onDone }: { c: any; onDone: (d: any) => void }) {
  const ex = c.explanation
  const [action, setAction] = useState<string>('')
  const [comment, setComment] = useState('')
  const [docs, setDocs] = useState<string>((ex.requested_documents || []).join('\n'))
  const [err, setErr] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const rec = c.claim.lane === 'fast_track' ? 'approve' : c.claim.lane === 'review' ? 'request_documents' : 'escalate'
  async function submit() {
    setBusy(true); setErr(null)
    try {
      onDone(await api(`/claims/${c.claim.claim_id}/decision`, { method: 'POST', json: { action, comment, requested_docs: action === 'request_documents' ? docs : null } }))
      setAction(''); setComment('')
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }
  if (!c.can_decide) return <p className="text-sm text-muted">{c.decision_block}</p>
  const opts = [
    { k: 'approve', label: 'Approve refund', tone: 'fast' as const },
    { k: 'request_documents', label: 'Request documents', tone: 'review' as const },
    { k: 'escalate', label: 'Escalate to audit', tone: 'audit' as const },
  ]
  return (
    <div className="space-y-4">
      <div className="grid gap-2" role="radiogroup" aria-label="Decision">
        {opts.map(o => (
          <button key={o.k} role="radio" aria-checked={action === o.k} onClick={() => setAction(o.k)}
            className={`text-left rounded-lg px-4 py-2.5 text-sm flex justify-between items-center transition-colors ${action === o.k ? `ring-2 font-semibold ${SEL[o.tone]}` : 'ring-1 ring-line-strong hover:bg-paper'}`}>
            {o.label}{rec === o.k && <span className="text-xs font-normal text-brand">Recommended</span>}
          </button>
        ))}
      </div>
      {action === 'request_documents' && (
        <label className="block text-sm text-muted">Documents to request, one per line
          <textarea value={docs} onChange={e => setDocs(e.target.value)} rows={3} className="mt-1.5 w-full rounded-lg border border-line-strong p-3 text-sm text-ink" />
        </label>
      )}
      {action && (
        <>
          <label className="block text-sm text-muted">Reason for your decision
            <textarea value={comment} onChange={e => setComment(e.target.value)} rows={3} placeholder="For example: export documents verified against customs data"
              className="mt-1.5 w-full rounded-lg border border-line-strong p-3 text-sm text-ink" />
          </label>
          {action !== rec && <p className="text-xs text-review flex gap-1.5"><Info size={14} className="shrink-0 mt-px" />This differs from the recommendation, so it is recorded as an override.</p>}
          <ErrorBox error={err} />
          <Btn onClick={submit} disabled={busy || comment.trim().length < 5} tone={opts.find(o => o.k === action)!.tone} className="w-full">
            {opts.find(o => o.k === action)!.label}
          </Btn>
          <p className="text-xs text-faint">The reason is saved to the audit log.</p>
        </>
      )}
    </div>
  )
}

function Tabs({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (k: string) => void }) {
  return (
    <div className="no-print flex gap-6 border-b border-line px-5 overflow-x-auto" role="tablist">
      {tabs.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={`py-3.5 text-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${value === k ? 'border-brand text-ink font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>{l}</button>
      ))}
    </div>
  )
}

export default function CaseView() {
  const { id } = useParams()
  const { data: c, error, loading, setData } = useAsync<any>(() => api(`/claims/${id}`), [id])
  const [tab, setTab] = useState('invoices')
  const [img, setImg] = useState<any>(null)
  if (loading && !c) return <Spinner />
  if (error) return <ErrorBox error={error} />
  if (!c) return null
  const ex = c.explanation
  const reasons: Reason[] = ex.reasons || []
  const max = Math.max(35, ...reasons.map(r => r.points))
  const flagged = c.invoices.filter((i: any) => i.flags.length && !(i.flags.length === 1 && i.flags[0] === 'NOLIST')).length
  const chart = c.returns.map((r: any) => ({ ...r, position: -r.net_vat, highlight: r.period === c.claim.period }))
  const lane = c.claim.lane
  const tp = c.taxpayer

  return (
    <div>
      <Link to="/queue" className="no-print text-sm text-muted hover:text-ink inline-flex items-center gap-1.5"><ArrowLeft size={16} />Refund queue</Link>

      {/* ---------------- verdict */}
      <section className="mt-5 bg-white rounded-xl border border-line overflow-hidden">
        <div className="h-1" style={{ background: LANE_COLOR[lane] }} aria-hidden />
        <div className="p-6 md:p-8">
          <div className="flex flex-wrap justify-between gap-x-10 gap-y-4">
            <div className="min-w-0 max-w-2xl">
              <h1 className="text-2xl font-semibold leading-tight">{tp.name}</h1>
              <p className="text-sm text-muted mt-2">
                Claim {c.claim.claim_id} for {period(c.claim.period)}, submitted {c.claim.submitted_on}
              </p>
              <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <div><dt className="sr-only">Sector</dt><dd className="text-muted">{tp.sector}</dd></div>
                <div className="flex gap-1.5"><dt className="text-faint">TIN</dt><dd className="num" title={c.tin_masked ? 'Visible only to the assigned officer' : undefined}>{tp.tin}</dd></div>
                <div className="flex gap-1.5"><dt className="text-faint">Registered</dt><dd>{tp.registration_date?.slice(0, 4)}</dd></div>
                {tp.group && <dd><Link to={`/groups/${tp.group.group_id}`} className="text-brand inline-flex items-center gap-1.5 hover:underline"><Network size={15} />{tp.group.name}</Link></dd>}
              </dl>
            </div>
            <div className="text-right">
              <div className="text-sm text-muted">Refund claimed</div>
              <div className="text-3xl font-semibold num mt-1">{M(c.claim.refund_claimed)}</div>
            </div>
          </div>

          <div className="mt-8 grid md:grid-cols-[auto_1fr] gap-x-10 gap-y-4 items-start">
            <div>
              <div className="text-sm text-muted">Recommendation</div>
              <div className="text-3xl font-semibold mt-1" style={{ color: LANE_COLOR[lane] }}>{LANE_LABEL[lane]}</div>
            </div>
            <div className="pt-1">
              <div className="flex justify-between text-sm mb-2"><span className="text-muted">Risk score</span><span className="num font-semibold">{c.claim.score?.toFixed(0)} of 100</span></div>
              <VerdictTrack score={c.claim.score ?? 0} lane={lane} />
            </div>
          </div>
          <p className="mt-4 text-[15px] leading-relaxed max-w-3xl">{ex.summary}</p>
        </div>
      </section>

      <div className="mt-6 grid lg:grid-cols-[minmax(0,1fr)_22rem] gap-6 items-start">
        {/* ---------------- reasons */}
        <div className="space-y-6 min-w-0">
          <Card title="Why TaxGuard recommends this" actions={<span className="text-xs text-faint">points add up to the score</span>}>
            {!reasons.length && <p className="text-sm text-muted">No risk rule fired for this claim.</p>}
            <div className="space-y-6">
              {GROUPS.map(g => {
                const items = reasons.filter(r => r.bucket === g.key)
                if (!items.length) return null
                return (
                  <div key={g.key}>
                    <h3 className="text-sm font-semibold">{g.title}</h3>
                    <p className="text-xs text-faint mt-0.5 mb-4">{g.note}</p>
                    <ul className="divide-y divide-line">
                      {items.map(r => (
                        <ReasonItem key={r.code} r={r} max={max}>
                          <FlagReviewCtl code={r.code} review={c.flag_reviews?.[r.code]} claimId={c.claim.claim_id} canReview={c.can_review_flags} onDone={setData} />
                        </ReasonItem>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>

            {ex.mitigations?.length > 0 && (
              <div className="mt-6 rounded-lg bg-fast-soft/70 p-5">
                <h3 className="text-sm font-semibold text-fast">What explains it</h3>
                <ul className="mt-3 space-y-3">
                  {ex.mitigations.map((m: Reason) => (
                    <li key={m.code} className="flex gap-4 text-sm">
                      <Code tone="good">{m.code}</Code>
                      <div className="flex-1"><div className="font-medium">{m.title}</div><div className="text-muted mt-0.5 leading-relaxed">{m.detail}</div></div>
                      <span className="num font-semibold text-fast w-16 text-right">{m.points.toFixed(0)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {ex.data_gaps?.length > 0 && (
              <div className="mt-6 rounded-lg bg-paper p-5">
                <h3 className="text-sm font-semibold">Missing records</h3>
                <p className="text-xs text-faint mt-0.5">Not scored either way, but the claim can't be fast-tracked until these are resolved.</p>
                <ul className="mt-3 space-y-3">
                  {ex.data_gaps.map((g: Reason) => (
                    <li key={g.code} className="flex gap-4 text-sm">
                      <Code tone="muted">{g.code}</Code>
                      <div className="flex-1"><div className="font-medium">{g.title}</div><div className="text-muted mt-0.5 leading-relaxed">{g.detail}</div>
                        <FlagReviewCtl code={g.code} review={c.flag_reviews?.[g.code]} claimId={c.claim.claim_id} canReview={c.can_review_flags} onDone={setData} /></div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {ex.floors?.map((f: Reason) => (
              <p key={f.code} className="mt-4 text-sm flex gap-2"><Info size={16} className="text-brand shrink-0 mt-0.5" /><span><span className="font-medium">{f.title}.</span> <span className="text-muted">{f.detail}</span></span></p>
            ))}
            {ex.anomaly?.top_features?.length > 0 && (
              <p className="mt-4 text-xs text-faint leading-relaxed">
                The anomaly model rates this claim more unusual than {pct(ex.anomaly.percentile)} of claims, mainly because of: {ex.anomaly.top_features.map((t: any) => t.label.toLowerCase()).join(', ')}.
              </p>
            )}
          </Card>

          {/* ---------------- evidence tabs */}
          <section className="bg-white rounded-xl border border-line">
            <Tabs value={tab} onChange={setTab} tabs={[
              ['invoices', flagged ? `Invoices (${flagged} of ${c.invoices.length} flagged)` : `Invoices (${c.invoices.length})`],
              ['returns', 'VAT returns'], ['financials', 'Financials'],
            ]} />
            <div className="p-5">
              {tab === 'invoices' && (
                <>
                  <ul className="divide-y divide-line">
                    {[...c.invoices].sort((a: any, b: any) => severity(b.flags) - severity(a.flags)).map((iv: any) => {
                      const bad = iv.flags.length && !(iv.flags.length === 1 && iv.flags[0] === 'NOLIST')
                      return (
                        <li key={iv.invoice_id} className="py-3.5 first:pt-0 grid grid-cols-[1fr_auto] md:grid-cols-[1fr_9rem_12rem_3rem] gap-x-4 gap-y-1 items-start">
                          <div className="min-w-0">
                            <div className="font-medium truncate">{iv.supplier_name}</div>
                            <div className="text-xs text-muted num mt-0.5">{iv.invoice_no}, {iv.invoice_date}</div>
                            {bad ? <p className="text-xs text-muted mt-1.5 leading-relaxed">{mainMessage(iv)}</p> : null}
                          </div>
                          <div className="num text-right font-medium">{M(iv.vat)}</div>
                          <div className="col-span-2 md:col-span-1"><InvoiceStatus flags={iv.flags} /></div>
                          <div className="text-right">{iv.has_image && <button onClick={() => setImg(iv)} aria-label={`View invoice ${iv.invoice_no}`} className="p-1.5 rounded-lg text-muted hover:text-brand hover:bg-brand-soft"><ImageIcon size={17} /></button>}</div>
                        </li>
                      )
                    })}
                  </ul>
                  <p className="text-xs text-faint mt-4">Invoice VAT totals {M(c.invoices.reduce((a: number, i: any) => a + i.vat, 0))} against input VAT claimed of {M(c.claim.input_vat_claimed)}.</p>
                </>
              )}
              {tab === 'returns' && (
                <div>
                  <p className="text-sm text-muted mb-4">Monthly VAT position. Bars above zero are refund claims; the blue bar is this claim.</p>
                  <div className="h-72">
                    <ResponsiveContainer>
                      <ComposedChart data={chart} margin={{ left: 0, right: 8 }}>
                        <CartesianGrid stroke="#eef1f5" vertical={false} />
                        <XAxis dataKey="period" tickFormatter={period} tick={{ fontSize: 11, fill: '#8a96a8' }} interval={3} axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={Mshort} tick={{ fontSize: 11, fill: '#8a96a8' }} width={64} axisLine={false} tickLine={false} />
                        <Tooltip formatter={(v: number) => M(v)} labelFormatter={period} />
                        <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                        <ReferenceLine y={0} stroke="#cfd7e2" />
                        <Bar dataKey="position" name="Refund position" radius={[3, 3, 0, 0]}>
                          {chart.map((d: any) => <Cell key={d.period} fill={d.highlight ? '#0a2a8c' : d.position > 0 ? '#d9b26e' : '#b9d6c5'} />)}
                        </Bar>
                        <Line dataKey="output_vat" name="Output VAT" stroke="#1b7a4b" dot={false} strokeWidth={1.75} />
                        <Line dataKey="input_vat" name="Input VAT" stroke="#b3242d" dot={false} strokeWidth={1.75} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
              {tab === 'financials' && (
                <div className="grid md:grid-cols-2 gap-8">
                  <table className="w-full text-sm">
                    <thead className="text-xs text-faint text-left"><tr><th className="py-2 font-normal">Year</th><th className="text-right font-normal">Turnover</th><th className="text-right font-normal">Margin</th><th className="text-right font-normal">Net profit</th></tr></thead>
                    <tbody>{c.financials.map((f: any) => (
                      <tr key={f.year} className="border-t border-line num"><td className="py-2.5">{f.year}</td><td className="text-right">{Mshort(f.turnover)}</td>
                        <td className="text-right">{pct(f.gross_margin, 1)}</td><td className={`text-right ${f.net_profit < 0 ? 'text-audit' : ''}`}>{Mshort(f.net_profit)}</td></tr>
                    ))}</tbody>
                  </table>
                  <div className="h-52">
                    <ResponsiveContainer>
                      <BarChart data={c.financials}><XAxis dataKey="year" tick={{ fontSize: 11, fill: '#8a96a8' }} axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={Mshort} tick={{ fontSize: 11, fill: '#8a96a8' }} width={56} axisLine={false} tickLine={false} />
                        <Tooltip formatter={(v: number) => M(v)} /><ReferenceLine y={0} stroke="#cfd7e2" />
                        <Bar dataKey="net_profit" name="Net profit" radius={[3, 3, 0, 0]}>{c.financials.map((f: any) => <Cell key={f.year} fill={f.net_profit < 0 ? '#b3242d' : '#1b7a4b'} />)}</Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* ---------------- action column */}
        <aside className="space-y-6 lg:sticky lg:top-6">
          <Card title="Next steps">
            <ul className="space-y-2.5 text-sm">
              {ex.recommended_actions?.map((a: string, i: number) => <li key={i} className="flex gap-2.5"><Check size={16} className="text-brand shrink-0 mt-0.5" />{a}</li>)}
            </ul>
            {ex.requested_documents?.length > 0 && (
              <div className="mt-5 pt-5 border-t border-line">
                <h3 className="text-sm font-semibold">Documents to request</h3>
                <ul className="text-sm mt-2.5 space-y-2 text-muted">{ex.requested_documents.map((d: string, i: number) => <li key={i} className="flex gap-2.5"><FileWarning size={16} className="text-review shrink-0 mt-0.5" />{d}</li>)}</ul>
              </div>
            )}
          </Card>
          <Card title="Your decision" className="no-print"><DecisionPanel c={c} onDone={setData} /></Card>
          {c.decisions.length > 0 && (
            <Card title="History">
              <ul className="space-y-4 text-sm">{c.decisions.map((d: any, i: number) => (
                <li key={i}>
                  <div className="font-medium">{d.action === 'approve' ? 'Approved' : d.action === 'escalate' ? 'Escalated' : 'Documents requested'}<span className="text-muted font-normal"> by {d.username}</span></div>
                  <p className="text-muted mt-0.5">{d.comment}</p>
                  <p className="text-xs text-faint mt-1">{new Date(d.created_at + 'Z').toLocaleString()}{d.followed_recommendation ? '' : ', override of the recommendation'}</p>
                </li>
              ))}</ul>
            </Card>
          )}
          <Btn tone="ghost" className="no-print w-full" onClick={() => window.print()}><Printer size={16} />Print evidence pack</Btn>
        </aside>
      </div>

      <Modal open={!!img} onClose={() => setImg(null)} title={img ? `${img.supplier_name}, ${img.invoice_no}` : ''} wide>
        {img && (
          <div className="grid md:grid-cols-5 gap-6">
            <div className="md:col-span-3 bg-paper rounded-xl p-3"><AuthImage path={`/invoices/${img.invoice_id}/image`} alt="Invoice image" className="w-full rounded-lg" /></div>
            <div className="md:col-span-2 text-sm space-y-4">
              <InvoiceStatus flags={img.flags} />
              <dl className="grid grid-cols-2 gap-y-2 num">
                <dt className="text-muted">Net</dt><dd className="text-right">{M(img.net, 2)}</dd><dt className="text-muted">VAT</dt><dd className="text-right">{M(img.vat, 2)}</dd>
                <dt className="text-muted">Total</dt><dd className="text-right font-semibold">{M(img.total, 2)}</dd><dt className="text-muted">Date</dt><dd className="text-right">{img.invoice_date}</dd>
              </dl>
              {img.messages.map((m: string, i: number) => <p key={i} className="text-muted leading-relaxed">{m}</p>)}
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
