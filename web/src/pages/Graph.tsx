import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ChevronRight, Printer, Search } from 'lucide-react'
import { api } from '../lib/api'
import { M, Mshort, pct } from '../lib/format'
import { Btn, Card, Chip, ErrorBox, LanePill, Spinner, Stat, useAsync } from '../components/ui'

type Risk = 'high' | 'medium' | 'low'
type Totals = { paid_abroad: number; to_lowtax: number; refunds_claimed: number; claims: number }
type GroupRow = Totals & { group_id: number; name: string; risk: Risk; entities: number; lesotho_entities: number; findings: number; codes: string[]; year: number; lesotho: { name: string }[]; demo_accounts: string[] }
type ClaimRow = { claim_id: number; period: string; refund_claimed: number; lane: string | null; score: number | null; status: string }
type Profile = { year: number; turnover?: number; gross_margin: number; sector_margin: number; net_profit: number; consecutive_loss_years: number; losses_carried_forward: number; rp_lowtax_pct: number }
type Node = { id: string; name: string; jurisdiction: string; foreign: boolean; low_tax: boolean; flagged: boolean; role: string; label_tin: string; profile: Profile | null; claims: ClaimRow[]; demo_login?: string | null }
type Edge = { source: string; target: string; amount: number; types: Record<string, number>; suspicious: boolean }
type Finding = { code: string; tin: string; severity: string; text: string }
type Group = { group_id: number; name: string; year: number; risk: Risk; nodes: Node[]; edges: Edge[]; findings: Finding[]; totals: Totals }
type Sel = { kind: 'node'; id: string } | { kind: 'edge'; i: number }

const RISK_TONE: Record<Risk, 'risk' | 'warn' | 'good'> = { high: 'risk', medium: 'warn', low: 'good' }
// Plain-language names for the group findings.
const ISSUE: Record<string, string> = { R09: 'Profits sent to a low-tax country', R10: 'Losses year after year while sales grow', R11: 'Very low profit, buys mostly from the group' }
const short = (name: string) => name.replace(/ \(Pty\) Ltd$| Ltd$| plc$/, '')
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/* ------------------------------------------------------------------ list */

function GroupList() {
  const { data, error, loading } = useAsync<GroupRow[]>(() => api('/graph/groups'), [])
  const [filter, setFilter] = useState<Risk | 'all'>('all')
  const [q, setQ] = useState('')
  if (loading && !data) return <Spinner />
  const rows = data ?? []
  const count = (r: Risk) => rows.filter(g => g.risk === r).length
  const term = q.trim().toLowerCase()
  const shown = rows.filter(g => (filter === 'all' || g.risk === filter) &&
    (!term || [g.name, ...g.lesotho.map(c => c.name), ...g.demo_accounts].some(s => s.toLowerCase().includes(term))))
  const lowTax = rows.reduce((s, g) => s + g.to_lowtax, 0)
  const year = rows[0]?.year ?? ''
  const tabs: [Risk | 'all', string, number][] = [['all', 'All', rows.length], ['high', 'High risk', count('high')], ['medium', 'Medium', count('medium')], ['low', 'Low', count('low')]]
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Group explorer</h1>
        <p className="text-sm text-muted">Multinational groups with companies in Lesotho. Each group is named after its foreign parent; its Lesotho companies are listed on the card.</p>
      </div>
      <ErrorBox error={error} />
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Groups" value={rows.length} />
        <Stat label="High risk" value={count('high')} tone="audit" />
        <Stat label={`Sent to low-tax countries`} value={Mshort(lowTax)} sub={`by Lesotho companies, ${year}`} tone="review" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
      <label className="relative w-full sm:w-72">
        <span className="sr-only">Search a group or Lesotho company</span>
        <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search a group or company" className="w-full rounded-lg border border-line bg-white pl-8 pr-3 py-1.5 text-sm outline-none focus:border-brand focus:ring-1 focus:ring-brand" />
      </label>
      <div role="tablist" aria-label="Filter by risk" className="flex flex-wrap gap-2">
        {tabs.map(([k, label, n]) => (
          <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
            className={`rounded-full px-3 py-1.5 text-sm ring-1 ${filter === k ? 'bg-brand text-white ring-brand' : 'bg-white text-ink ring-line hover:ring-brand'}`}>
            {label} <span className={filter === k ? 'text-white/80' : 'text-muted'}>{n}</span>
          </button>
        ))}
      </div>
      </div>
      {shown.length === 0 && <p className="text-sm text-muted">No group matches “{q}”. Only companies that belong to a foreign group appear here.</p>}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {shown.map(g => (
          <Link key={g.group_id} to={`/groups/${g.group_id}`} className="group block bg-white border border-line rounded-xl p-4 hover:border-brand focus-visible:outline-2 focus-visible:outline-brand">
            <div className="flex justify-between items-start gap-2">
              <div className="font-semibold">{g.name}</div>
              <Chip tone={RISK_TONE[g.risk]}>{g.risk} risk</Chip>
            </div>
            {g.demo_accounts.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{g.demo_accounts.map(u => <Chip key={u} tone="brand">Demo login: {u}</Chip>)}</div>}
            <div className="text-xs text-muted mt-1.5">
              {g.lesotho.length ? <>In Lesotho: <span className="text-ink">{g.lesotho.slice(0, 2).map(c => short(c.name)).join(', ')}</span>{g.lesotho.length > 2 && ` +${g.lesotho.length - 2} more`}</> : 'No companies in Lesotho'}
              <span> · {g.entities - g.lesotho_entities} abroad</span>
            </div>
            <dl className="grid grid-cols-2 gap-2 mt-3 text-sm">
              <div><dt className="text-[11px] text-muted">To low-tax countries</dt><dd className={`num font-semibold ${!g.to_lowtax ? 'text-muted font-normal' : g.risk !== 'low' ? 'text-audit' : ''}`}>{g.to_lowtax ? Mshort(g.to_lowtax) : 'None'}</dd></div>
              <div><dt className="text-[11px] text-muted">VAT refunds claimed</dt><dd className={`num font-semibold ${!g.refunds_claimed ? 'text-muted font-normal' : ''}`}>{g.refunds_claimed ? Mshort(g.refunds_claimed) : 'None'}</dd></div>
            </dl>
            {g.codes.length > 0 && <ul className="mt-3 space-y-1">{g.codes.map(c => <li key={c} className="text-xs text-audit flex gap-1.5"><span aria-hidden>•</span>{ISSUE[c] ?? c}</li>)}</ul>}
            <div className="mt-3 text-xs font-medium text-brand inline-flex items-center gap-0.5">Open group <ChevronRight size={14} className="transition-transform group-hover:translate-x-0.5" /></div>
          </Link>
        ))}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ map */

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    ro.observe(ref.current)
    setW(Math.round(ref.current.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

// Splits a name into at most two lines that fit `chars` characters each.
function lines(name: string, chars: number): string[] {
  const words = short(name).split(' ')
  const out = ['']
  for (const w of words) {
    const cur = out[out.length - 1]
    if (!cur || (cur + ' ' + w).length <= chars) out[out.length - 1] = cur ? `${cur} ${w}` : w
    else if (out.length < 2) out.push(w)
    else { out[1] = `${out[1]} ${w}`; break }
  }
  return out.map(l => (l.length > chars + 2 ? l.slice(0, chars) + '…' : l))
}

function MoneyMap({ g, sel, onSelect }: { g: Group; sel: Sel | null; onSelect: (s: Sel) => void }) {
  const [ref, W] = useWidth<HTMLDivElement>()
  const local = g.nodes.filter(n => !n.foreign)
  const abroad = g.nodes.filter(n => n.foreign)
  const narrow = W < 520
  const boxW = Math.max(118, Math.min(220, Math.round((W - (narrow ? 52 : 160)) / 2)))
  const boxH = 60, rowH = narrow ? 76 : 84, padY = 34
  const rows = Math.max(local.length, abroad.length, 1)
  const H = padY * 2 + rows * rowH - (rowH - boxH) + 8
  const chars = Math.floor((boxW - 20) / (narrow ? 6.4 : 7))
  const pos = useMemo(() => {
    const p: Record<string, { x: number; y: number }> = {}
    const place = (list: Node[], x: number) => {
      const top = padY + 14 + ((rows - list.length) * rowH) / 2
      list.forEach((n, i) => { p[n.id] = { x, y: top + i * rowH } })
    }
    place(local, 0); place(abroad, W - boxW)
    return p
  }, [local, abroad, W, boxW, rows, rowH])
  const max = Math.max(1, ...g.edges.map(e => e.amount))
  const selNode = sel?.kind === 'node' ? sel.id : null
  const selEdge = sel?.kind === 'edge' ? sel.i : null
  const near = (i: number) => selNode != null && (g.edges[i].source === selNode || g.edges[i].target === selNode)
  const key = (e: KeyboardEvent, s: Sel) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(s) } }

  return (
    <div ref={ref} className="w-full">
      {W > 0 && (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Money flows in ${g.name}`} className="block select-none">
          <text x={0} y={16} fontSize={12} fontWeight={600} fill="var(--color-muted)">IN LESOTHO</text>
          <text x={W} y={16} fontSize={12} fontWeight={600} fill="var(--color-muted)" textAnchor="end">GROUP COMPANIES ABROAD</text>
          {g.edges.map((e, i) => {
            const a = pos[e.source], b = pos[e.target]
            if (!a || !b) return null
            const x1 = a.x + boxW, y1 = a.y + boxH / 2, x2 = b.x - 6, y2 = b.y + boxH / 2, mx = (x1 + x2) / 2
            const d = `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`
            const on = selEdge === i || near(i)
            const dim = sel != null && !on
            const col = e.suspicious ? 'var(--color-audit)' : on ? 'var(--color-brand)' : '#9aa7b6'
            const w = 1.5 + 7 * Math.sqrt(e.amount / max)
            const s = g.nodes.find(n => n.id === e.source), t = g.nodes.find(n => n.id === e.target)
            return (
              <g key={i} role="button" tabIndex={0} aria-label={`${s?.name} paid ${t?.name} ${M(e.amount)}`} aria-pressed={selEdge === i}
                onClick={() => onSelect({ kind: 'edge', i })} onKeyDown={ev => key(ev, { kind: 'edge', i })} className="cursor-pointer outline-none [&:focus-visible>path:nth-child(2)]:stroke-brand">
                <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(16, w + 10)} />
                <path d={d} fill="none" stroke={col} strokeWidth={selEdge === i ? w + 2 : w} strokeOpacity={dim ? 0.25 : 0.85} strokeLinecap="round" />
                <path d={`M${x2 - 8} ${y2 - 6} L${x2 + 2} ${y2} L${x2 - 8} ${y2 + 6}z`} fill={col} fillOpacity={dim ? 0.25 : 0.9} />
              </g>
            )
          })}
          {g.nodes.map(n => {
            const p = pos[n.id]
            if (!p) return null
            const on = selNode === n.id
            const fill = n.foreign ? (n.low_tax ? '#fdf0e3' : '#ffffff') : 'var(--color-brand)'
            const stroke = n.foreign ? (n.low_tax ? '#e07a1f' : '#b8c3cf') : 'var(--color-brand)'
            const ink = n.foreign ? 'var(--color-ink)' : '#ffffff'
            const L = lines(n.name, chars)
            const sub = n.foreign ? (n.low_tax ? 'Low-tax country' : n.jurisdiction) : n.demo_login ? `Demo: ${n.demo_login}` : n.flagged ? 'Needs attention' : 'Lesotho'
            return (
              <g key={n.id} role="button" tabIndex={0} aria-label={`${n.name}${n.flagged ? ', needs attention' : ''}`} aria-pressed={on}
                onClick={() => onSelect({ kind: 'node', id: n.id })} onKeyDown={ev => key(ev, { kind: 'node', id: n.id })} className="cursor-pointer outline-none [&:focus-visible>rect:first-child]:stroke-ink">
                <rect x={p.x} y={p.y} width={boxW} height={boxH} rx={10} fill={fill} stroke={on ? 'var(--color-ink)' : n.flagged ? 'var(--color-audit)' : stroke} strokeWidth={on ? 3 : n.flagged ? 3 : 1.5} />
                <text x={p.x + 10} y={p.y + (L.length > 1 ? 19 : 26)} fontSize={narrow ? 11.5 : 12.5} fontWeight={600} fill={ink}>
                  {L.map((l, i) => <tspan key={i} x={p.x + 10} dy={i ? 14 : 0}>{l}</tspan>)}
                </text>
                <text x={p.x + 10} y={p.y + boxH - 9} fontSize={10.5} fill={n.foreign ? (n.low_tax ? '#b35c0f' : 'var(--color-muted)') : n.flagged ? '#ffd7d4' : '#c9d3ff'}>{sub}</text>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ side panel */

function Fig({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="rounded-lg bg-paper px-3 py-2">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={`num font-semibold ${bad ? 'text-audit' : ''}`}>{value}</div>
    </div>
  )
}

function Details({ g, sel, onSelect }: { g: Group; sel: Sel | null; onSelect: (s: Sel) => void }) {
  if (!sel) return <p className="text-sm text-muted">Tap a company or an arrow on the map.</p>
  const name = (id: string) => short(g.nodes.find(n => n.id === id)?.name ?? id)

  if (sel.kind === 'edge') {
    const e = g.edges[sel.i]
    if (!e) return null
    return (
      <div className="space-y-3 text-sm">
        <div className="flex items-center gap-1.5 font-semibold flex-wrap">{name(e.source)} <ArrowRight size={15} className="text-muted" /> {name(e.target)}</div>
        <div><div className="text-[11px] text-muted">Paid in {g.year}</div><div className={`text-2xl font-semibold num ${e.suspicious ? 'text-audit' : ''}`}>{M(e.amount)}</div></div>
        <ul className="divide-y divide-line">{Object.entries(e.types).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
          <li key={k} className="flex justify-between py-1.5"><span className="text-muted">{cap(k)}</span><span className="num">{M(v)}</span></li>
        ))}</ul>
        {e.suspicious && <p className="rounded-lg bg-audit-soft text-audit px-3 py-2 text-xs">Flagged: this money goes to a group company in a low-tax country, which can be a way to move profit out of Lesotho.</p>}
        <div className="flex gap-2 flex-wrap">
          <button className="text-xs text-brand hover:underline" onClick={() => onSelect({ kind: 'node', id: e.source })}>About {name(e.source)}</button>
          <button className="text-xs text-brand hover:underline" onClick={() => onSelect({ kind: 'node', id: e.target })}>About {name(e.target)}</button>
        </div>
      </div>
    )
  }

  const n = g.nodes.find(x => x.id === sel.id)
  if (!n) return null
  const out = g.edges.map((e, i) => ({ e, i })).filter(({ e }) => e.source === n.id).sort((a, b) => b.e.amount - a.e.amount)
  const inc = g.edges.map((e, i) => ({ e, i })).filter(({ e }) => e.target === n.id).sort((a, b) => b.e.amount - a.e.amount)
  const flows = n.foreign ? inc : out
  const p = n.profile
  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="font-semibold">{n.name}</div>
        <div className="flex flex-wrap gap-1 mt-1">
          <Chip>{n.foreign ? n.jurisdiction.replace(' (low-tax)', '') : 'Lesotho'}</Chip>
          {n.low_tax && <Chip tone="warn">low-tax country</Chip>}
          {n.flagged && <Chip tone="risk">needs attention</Chip>}
          <Chip>{n.role}</Chip>
          {n.demo_login && <Chip tone="brand">Demo login: {n.demo_login}</Chip>}
        </div>
      </div>
      {p?.turnover != null && (
        <div className="grid grid-cols-2 gap-2">
          <Fig label={`Sales ${p.year}`} value={Mshort(p.turnover)} />
          <Fig label="Profit / loss" value={Mshort(p.net_profit)} bad={p.net_profit < 0} />
          <Fig label="Paid to low-tax group" value={`${pct(p.rp_lowtax_pct, 1)} of sales`} bad={p.rp_lowtax_pct > 0.05} />
          <Fig label="Loss years in a row" value={String(p.consecutive_loss_years)} bad={p.consecutive_loss_years >= 4} />
        </div>
      )}
      {flows.length > 0 && (
        <div>
          <div className="text-xs font-medium text-muted mb-1">{n.foreign ? 'Money received from Lesotho' : 'Money paid to the group'}</div>
          <ul className="divide-y divide-line">{flows.map(({ e, i }) => (
            <li key={i}><button onClick={() => onSelect({ kind: 'edge', i })} className="w-full flex justify-between gap-2 py-1.5 text-left hover:text-brand">
              <span className={e.suspicious ? 'text-audit' : ''}>{n.foreign ? name(e.source) : name(e.target)}</span><span className="num">{Mshort(e.amount)}</span>
            </button></li>
          ))}</ul>
        </div>
      )}
      {!n.foreign && (
        <div>
          <div className="text-xs font-medium text-muted mb-1">Latest VAT refund claims</div>
          {n.claims.length === 0 ? <p className="text-xs text-muted">No refund claims.</p> : (
            <ul className="divide-y divide-line">{n.claims.map(c => (
              <li key={c.claim_id}><Link to={`/claims/${c.claim_id}`} className="flex items-center justify-between gap-2 py-1.5 hover:text-brand">
                <span className="num">{c.period} · {Mshort(c.refund_claimed)}</span><span className="flex items-center gap-1"><LanePill lane={c.lane} /><ChevronRight size={14} className="text-muted" /></span>
              </Link></li>
            ))}</ul>
          )}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ page */

function GroupView({ gid }: { gid: string }) {
  const { data: g, error, loading } = useAsync<Group>(() => api(`/graph/groups/${gid}`), [gid])
  const [sel, setSel] = useState<Sel | null>(null)
  useEffect(() => {
    if (!g) return
    // Start on the company that sends the largest share of its sales to a low-tax country.
    const local = g.nodes.filter(n => !n.foreign)
    // Our demo company comes first when the group has one.
    const first = local.find(n => n.demo_login) ?? [...local].sort((a, b) => (b.profile?.rp_lowtax_pct ?? 0) - (a.profile?.rp_lowtax_pct ?? 0) || Number(b.flagged) - Number(a.flagged))[0] ?? g.nodes[0]
    setSel(first ? { kind: 'node', id: first.id } : null)
  }, [g])
  if (error) return <ErrorBox error={error} />
  if (loading || !g) return <Spinner />
  const t = g.totals
  const nLocal = g.nodes.filter(n => !n.foreign).length
  const flagged = g.nodes.filter(n => n.flagged).length
  const byTin: Record<string, Finding[]> = {}
  g.findings.forEach(f => { (byTin[f.tin] ??= []).push(f) })

  return (
    <div className="space-y-4">
      <Link to="/groups" className="no-print text-sm text-muted hover:text-ink inline-flex items-center gap-1"><ArrowLeft size={15} />All groups</Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold flex items-center gap-2 flex-wrap">{g.name} <Chip tone={RISK_TONE[g.risk]}>{g.risk} risk</Chip></h1>
          {nLocal === 0 ? <p className="text-sm text-muted mt-1">This group has no companies registered in Lesotho, so there is nothing to check yet.</p>
          : t.paid_abroad === 0 ? <p className="text-sm text-muted mt-1">In {g.year}, its Lesotho companies made no payments to the group abroad and claimed <b className="text-ink num">{Mshort(t.refunds_claimed)}</b> in VAT refunds.</p>
          : <p className="text-sm text-muted mt-1 max-w-2xl">
            In {g.year}, its Lesotho companies paid <b className="text-ink num">{Mshort(t.paid_abroad)}</b> to group companies abroad
            {t.to_lowtax > 0 && <>, including <b className="text-audit num">{Mshort(t.to_lowtax)}</b> to low-tax countries</>}, and claimed <b className="text-ink num">{Mshort(t.refunds_claimed)}</b> in VAT refunds.
          </p>}
        </div>
        <Btn tone="ghost" className="no-print" onClick={() => window.print()}><Printer size={16} />Print summary</Btn>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Companies" value={g.nodes.length} sub={`${nLocal} in Lesotho`} />
        <Stat label="Paid to the group abroad" value={Mshort(t.paid_abroad)} sub={String(g.year)} tone="brand" />
        <Stat label="To low-tax countries" value={Mshort(t.to_lowtax)} sub={t.paid_abroad ? `${pct(t.to_lowtax / t.paid_abroad)} of it` : undefined} tone={t.to_lowtax > 0 ? 'audit' : undefined} />
        <Stat label="VAT refunds claimed" value={Mshort(t.refunds_claimed)} sub={`${t.claims} claims in ${g.year}`} tone="review" />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 min-w-0" title="Where the money goes" actions={<span className="text-xs text-muted hidden sm:inline">Tap a company or an arrow</span>}>
          <MoneyMap g={g} sel={sel} onSelect={setSel} />
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-brand" />Lesotho company</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded border border-[#e07a1f] bg-[#fdf0e3]" />Low-tax country</span>
            <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 bg-audit" />Flagged payment</span>
            <span>Thicker arrow = more money</span>
          </div>
        </Card>
        <Card title="Details" className="min-w-0">
          <Details g={g} sel={sel} onSelect={setSel} />
        </Card>
      </div>

      <Card title={g.findings.length ? `What we found · ${flagged} of ${nLocal} Lesotho companies` : 'What we found'}>
        {g.findings.length === 0 ? (
          <p className="text-sm text-muted">Nothing unusual. Payments to the group look normal for companies of this size.</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">{Object.entries(byTin).map(([tin, fs]) => (
            <li key={tin}>
              <button onClick={() => setSel({ kind: 'node', id: tin })} className={`w-full text-left rounded-lg border px-3 py-2.5 hover:border-brand ${sel?.kind === 'node' && sel.id === tin ? 'border-brand bg-brand-soft/40' : 'border-line'}`}>
                <div className="font-medium text-sm flex items-center justify-between gap-2">{g.nodes.find(n => n.id === tin)?.name ?? tin}<ChevronRight size={15} className="text-muted shrink-0" /></div>
                <ul className="mt-1 space-y-0.5">{fs.map(f => <li key={f.code} className="text-xs text-audit flex gap-1.5"><span aria-hidden>•</span>{ISSUE[f.code] ?? f.code}</li>)}</ul>
              </button>
            </li>
          ))}</ul>
        )}
      </Card>
    </div>
  )
}

export default function Graph() {
  const { gid } = useParams()
  // `key` gives each group a fresh page, so data from one group never shows on another.
  return gid ? <GroupView key={gid} gid={gid} /> : <GroupList />
}
