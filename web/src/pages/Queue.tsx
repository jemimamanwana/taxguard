import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, SlidersHorizontal } from 'lucide-react'
import { api } from '../lib/api'
import { M, RULE_SHORT, period } from '../lib/format'
import { ErrorBox, LANE_COLOR, PageHeader, Spinner, useAsync } from '../components/ui'

type Row = {
  claim_id: number; tin: string; taxpayer: string; sector: string; period: string; refund_claimed: number; status: string
  score: number; lane: string; assigned_officer: string; codes: string[]; mitigations: string[]; summary: string; source: string
}

const TABS = [
  { k: '', label: 'All' }, { k: 'audit', label: 'Audit' }, { k: 'review', label: 'Officer review' }, { k: 'fast_track', label: 'Fast-track' },
]

function reasonLine(r: Row) {
  if (!r.codes.length) {
    return r.mitigations.length
      ? <span className="text-fast">Explained by {r.mitigations.map(m => RULE_SHORT[m]?.toLowerCase()).join(' and ')}</span>
      : <span className="text-faint">No flags</span>
  }
  const first = r.codes.slice(0, 2).map(c => RULE_SHORT[c]).join(', ')
  return <>{first}{r.codes.length > 2 && <span className="text-faint">, +{r.codes.length - 2} more</span>}</>
}

export default function Queue() {
  const nav = useNavigate()
  const [lane, setLane] = useState('')
  const [status, setStatus] = useState('pending')
  const [sector, setSector] = useState('')
  const [per, setPer] = useState('')
  const [q, setQ] = useState('')
  const [mine, setMine] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const filters = useAsync<{ sectors: string[]; periods: string[] }>(() => api('/claims/filters'), [])
  const params = new URLSearchParams({ status, ...(lane && { lane }), ...(sector && { sector }), ...(per && { period: per }), ...(q && { q }), ...(mine && { mine: 'true' }) })
  const data = useAsync<{ total: number; lane_counts: Record<string, number>; items: Row[] }>(() => api(`/claims?${params}&limit=300`), [params.toString()])
  const counts = data.data?.lane_counts || {}
  const all = Object.values(counts).reduce((a, b) => a + b, 0)
  const activeFilters = [status !== 'pending', !!sector, !!per, mine].filter(Boolean).length
  const select = 'rounded-lg border border-line-strong bg-white text-sm px-3 py-2'

  return (
    <div>
      <PageHeader title="Refund queue" sub="Highest risk first. The lane is a recommendation; you make the decision." />

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg bg-white border border-line p-1" role="tablist" aria-label="Lane">
          {TABS.map(t => {
            const active = lane === t.k
            const n = t.k ? counts[t.k] || 0 : all
            return (
              <button key={t.k} role="tab" aria-selected={active} onClick={() => setLane(t.k)}
                className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors ${active ? 'bg-ink text-white' : 'text-muted hover:text-ink'}`}>
                {t.k && <span className="w-2 h-2 rounded-full" style={{ background: LANE_COLOR[t.k] }} />}
                {t.label}<span className={`num text-xs ${active ? 'text-white/70' : 'text-faint'}`}>{n}</span>
              </button>
            )
          })}
        </div>
        <div className="relative flex-1 min-w-48 max-w-xs">
          <Search size={16} className="absolute left-3 top-2.5 text-faint" />
          <input aria-label="Search taxpayer" value={q} onChange={e => setQ(e.target.value)} placeholder="Search taxpayer"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-line-strong bg-white text-sm" />
        </div>
        <button onClick={() => setShowFilters(s => !s)} aria-expanded={showFilters}
          className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted hover:text-ink hover:bg-white">
          <SlidersHorizontal size={16} />Filters{activeFilters > 0 && <span className="num rounded-full bg-brand text-white text-[11px] px-1.5">{activeFilters}</span>}
        </button>
      </div>

      {showFilters && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <select aria-label="Status" value={status} onChange={e => setStatus(e.target.value)} className={select}>
            <option value="pending">Awaiting decision</option><option value="docs_requested">Documents requested</option>
            <option value="escalated">Escalated</option><option value="approved">Approved</option><option value="all">All statuses</option>
          </select>
          <select aria-label="Sector" value={sector} onChange={e => setSector(e.target.value)} className={select}>
            <option value="">All sectors</option>{filters.data?.sectors.map(s => <option key={s}>{s}</option>)}
          </select>
          <select aria-label="Period" value={per} onChange={e => setPer(e.target.value)} className={select}>
            <option value="">All periods</option>{filters.data?.periods.map(s => <option key={s} value={s}>{period(s)}</option>)}
          </select>
          <label className="text-sm text-muted flex items-center gap-2"><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} className="accent-brand" />Assigned to me</label>
        </div>
      )}

      <div className="mt-6 bg-white rounded-xl border border-line overflow-hidden">
        {data.loading && !data.data ? <Spinner /> : <div className="p-4 empty:hidden"><ErrorBox error={data.error} /></div>}
        {data.data && (
          <>
            <div className="hidden md:grid grid-cols-[1fr_minmax(0,1.1fr)_9rem_4rem] gap-6 px-6 py-3 text-xs text-faint border-b border-line">
              <span>Taxpayer</span><span>Why</span><span className="text-right">Refund claimed</span><span className="text-right">Score</span>
            </div>
            <ul>
              {data.data.items.map(r => (
                <li key={r.claim_id}>
                  <button onClick={() => nav(`/claims/${r.claim_id}`)}
                    className="relative w-full text-left grid md:grid-cols-[1fr_minmax(0,1.1fr)_9rem_4rem] gap-x-6 gap-y-1 px-6 py-4 border-b border-line last:border-b-0 hover:bg-paper/70 transition-colors">
                    <span className="absolute left-0 top-3 bottom-3 w-1 rounded-r" style={{ background: LANE_COLOR[r.lane] }} aria-hidden />
                    <span className="min-w-0">
                      <span className="block font-semibold text-[15px] truncate">{r.taxpayer}</span>
                      <span className="block text-xs text-muted mt-0.5 truncate">{r.sector}, {period(r.period)}{r.source === 'portal' && ', submitted online'}</span>
                    </span>
                    <span className="text-sm text-muted self-center min-w-0 truncate">{reasonLine(r)}</span>
                    <span className="num font-semibold md:text-right self-center">{M(r.refund_claimed)}</span>
                    <span className="num text-sm md:text-right self-center" style={{ color: LANE_COLOR[r.lane] }}>
                      <span className="sr-only">Score </span>{r.score?.toFixed(0)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {!data.data.items.length && <div className="p-12 text-center text-sm text-muted">No claims match these filters. Clear a filter to see more.</div>}
          </>
        )}
      </div>
      {data.data && <p className="mt-3 text-xs text-faint">{data.data.total} claims. The coloured edge shows the recommended lane.</p>}
    </div>
  )
}
