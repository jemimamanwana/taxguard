import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Search, SlidersHorizontal } from 'lucide-react'
import { api } from '../lib/api'
import { M } from '../lib/format'
import { ErrorBox, LanePill, Spinner, useAsync } from '../components/ui'

type Row = {
  claim_id: number; tin: string; taxpayer: string; sector: string; period: string; refund_claimed: number; status: string
  score: number; lane: string; assigned_officer: string; codes: string[]; mitigations: string[]; summary: string; source: string
}

const TABS = [
  { k: '', label: 'All' }, { k: 'audit', label: 'Audit' }, { k: 'review', label: 'Officer review' }, { k: 'fast_track', label: 'Fast-track' },
]

// One plain-language reason per claim in the list; the full flag list, codes and evidence are on the claim page.
const REASON: Record<string, string> = {
  R01: 'Claims a refund almost every month', R02: 'Input VAT not backed by invoices', R03: 'Supplier never declared the sale',
  R04: 'Same invoice claimed before', R05: 'Reverse-charge VAT missing', R06: 'Input VAT high for its sector',
  R07: 'Refund much bigger than usual', R08: 'Buys from risky suppliers', R09: 'Fees paid to low-tax group company',
  R10: 'Years of losses', R11: 'Thin margins on group sales', R12: 'Group loans and ongoing losses', ANOM: 'Unusual compared with peers',
  D01: 'Financial statements missing', D02: 'Returns not filed', D03: 'Records don’t agree',
}
const EXPLAINED: Record<string, string> = { M01: 'exports', M02: 'capital purchases', M03: 'clean history', M04: 'seasonal trade' }
const STATUS: Record<string, string> = { pending: 'Pending', docs_requested: 'Documents requested', escalated: 'Escalated', approved: 'Approved', adjusted: 'Adjusted' }

function reason(r: Row) {
  if (r.codes.length) return { text: REASON[r.codes[0]] ?? r.codes[0], more: r.codes.length - 1, tone: 'text-ink' }
  if (r.mitigations.length) return { text: `Explained by ${EXPLAINED[r.mitigations[0]] ?? 'context'}`, more: 0, tone: 'text-fast' }
  return { text: 'Nothing unusual', more: 0, tone: 'text-muted' }
}

const selectCls = 'rounded-lg border border-line bg-white px-2 py-1.5 text-sm'

export default function Queue() {
  const [lane, setLane] = useState('')
  const [status, setStatus] = useState('pending')
  const [sector, setSector] = useState('')
  const [period, setPeriod] = useState('')
  const [q, setQ] = useState('')
  const [mine, setMine] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const filters = useAsync<{ sectors: string[]; periods: string[] }>(() => api('/claims/filters'), [])
  const params = new URLSearchParams({ status, ...(lane && { lane }), ...(sector && { sector }), ...(period && { period }), ...(q && { q }), ...(mine && { mine: 'true' }) })
  const data = useAsync<{ total: number; lane_counts: Record<string, number>; items: Row[] }>(() => api(`/claims?${params}&limit=300`), [params.toString()])
  const counts = data.data?.lane_counts || {}
  const all = Object.values(counts).reduce((a, b) => a + b, 0)
  const extraFilters = [sector, period, mine].filter(Boolean).length
  const showStatus = status === 'all'

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold">Refund queue</h1>
      <p className="text-sm text-muted">Highest risk first. You make the decision.</p>

      <div className="mt-5 flex flex-wrap gap-2" role="tablist">
        {TABS.map(t => {
          const n = t.k ? counts[t.k] || 0 : all
          const active = lane === t.k
          return (
            <button key={t.k} role="tab" aria-selected={active} onClick={() => setLane(t.k)}
              className={`rounded-full px-3.5 py-1.5 text-sm ring-1 transition ${active ? 'bg-ink text-white ring-ink' : 'bg-white ring-line hover:bg-paper'}`}>
              {t.label} <span className={`num ml-1 ${active ? 'text-white/70' : 'text-muted'}`}>{n}</span>
            </button>
          )
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 basis-full sm:basis-auto sm:flex-1 sm:max-w-xs">
          <Search size={15} className="absolute left-2.5 top-2.5 text-muted" aria-hidden />
          <input aria-label="Search taxpayer" value={q} onChange={e => setQ(e.target.value)} placeholder="Search taxpayer"
            className="w-full rounded-lg border border-line bg-white py-1.5 pl-8 pr-3 text-sm" />
        </div>
        <select aria-label="Status" value={status} onChange={e => setStatus(e.target.value)} className={selectCls}>
          <option value="pending">Pending</option><option value="docs_requested">Documents requested</option>
          <option value="escalated">Escalated</option><option value="approved">Approved</option><option value="all">All statuses</option>
        </select>
        <button onClick={() => setShowFilters(s => !s)} aria-expanded={showFilters}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ring-1 ${showFilters || extraFilters ? 'bg-brand-soft text-brand ring-brand/30' : 'bg-white ring-line hover:bg-paper'}`}>
          <SlidersHorizontal size={15} aria-hidden />Filters{extraFilters ? <span className="num">· {extraFilters}</span> : null}
        </button>
      </div>
      {showFilters && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-white p-2 ring-1 ring-line">
          <select aria-label="Sector" value={sector} onChange={e => setSector(e.target.value)} className={selectCls}>
            <option value="">All sectors</option>{filters.data?.sectors.map(s => <option key={s}>{s}</option>)}
          </select>
          <select aria-label="Period" value={period} onChange={e => setPeriod(e.target.value)} className={selectCls}>
            <option value="">All periods</option>{filters.data?.periods.map(s => <option key={s}>{s}</option>)}
          </select>
          <label className="flex items-center gap-1.5 px-1 text-sm"><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} />Assigned to me</label>
          {extraFilters > 0 && <button onClick={() => { setSector(''); setPeriod(''); setMine(false) }} className="ml-auto px-2 text-sm text-brand hover:underline">Clear</button>}
        </div>
      )}

      <div className="mt-4 overflow-hidden rounded-xl border border-line bg-white">
        {data.loading && !data.data ? <Spinner /> : <ErrorBox error={data.error} />}
        {data.data && (
          <>
            <div className="hidden grid-cols-[minmax(0,1.6fr)_9.5rem_minmax(0,1.5fr)_7.5rem_1.25rem] gap-4 border-b border-line bg-paper px-4 py-2 text-xs font-medium text-muted md:grid">
              <span>Taxpayer</span><span>Risk</span><span>Main reason</span><span className="text-right">Refund</span><span />
            </div>
            <ul>
              {data.data.items.map(r => {
                const why = reason(r)
                return (
                  <li key={r.claim_id} className="border-b border-line last:border-0">
                    <Link to={`/claims/${r.claim_id}`}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-brand-soft/40 focus-visible:bg-brand-soft/40 md:grid-cols-[minmax(0,1.6fr)_9.5rem_minmax(0,1.5fr)_7.5rem_1.25rem] md:gap-y-0">
                      <div className="col-start-1 row-start-1 min-w-0 md:col-start-auto md:row-start-auto">
                        <div className="truncate font-medium">{r.taxpayer}</div>
                        <div className="text-xs text-muted num">{r.period}{showStatus && ` · ${STATUS[r.status] ?? r.status}`}</div>
                      </div>
                      <div className="col-start-1 row-start-2 flex items-center gap-2 md:col-start-auto md:row-start-auto">
                        <LanePill lane={r.lane} /><span className="num text-xs text-muted">{r.score.toFixed(0)}</span>
                      </div>
                      <div className={`col-span-2 col-start-1 row-start-3 min-w-0 truncate text-sm md:col-span-1 md:col-start-auto md:row-start-auto ${why.tone}`}>
                        {why.text}{why.more > 0 && <span className="text-muted"> · +{why.more} more</span>}
                      </div>
                      <div className="col-start-2 row-start-1 whitespace-nowrap text-right font-semibold num md:col-start-auto md:row-start-auto">{M(r.refund_claimed)}</div>
                      <ChevronRight size={16} className="hidden text-muted md:block" aria-hidden />
                    </Link>
                  </li>
                )
              })}
            </ul>
            {!data.data.items.length && <div className="p-8 text-center text-sm text-muted">No claims match these filters.</div>}
            <div className="border-t border-line px-4 py-2 text-xs text-muted">{data.data.total} claims</div>
          </>
        )}
      </div>
    </div>
  )
}
