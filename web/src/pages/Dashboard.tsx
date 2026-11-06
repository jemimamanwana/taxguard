import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../lib/api'
import { Mshort, pct, period } from '../lib/format'
import { Card, ErrorBox, LANE_COLOR, PageHeader, Spinner, useAsync } from '../components/ui'

// muted lane tones for charts, so the verdict colours stay strongest where decisions are made
const C = { fast_track: '#5da383', review: '#d6a64f', audit: '#c45a61' }
const axis = { fontSize: 11, fill: '#8a96a8' }

function LaneChart({ data, money }: { data: any[]; money?: boolean }) {
  return (
    <div className="h-64">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ left: 0, right: 4, top: 4 }}>
          <CartesianGrid stroke="#eef1f5" vertical={false} />
          <XAxis dataKey="period" tickFormatter={period} tick={axis} interval={5} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={money ? Mshort : undefined} tick={axis} width={money ? 76 : 36} axisLine={false} tickLine={false} />
          <Tooltip labelFormatter={period} formatter={(v: number) => (money ? Mshort(v) : v)} cursor={{ fill: '#f4f6f9' }} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
          <Bar dataKey="fast_track" stackId="a" name="Fast-track" fill={C.fast_track} />
          <Bar dataKey="review" stackId="a" name="Officer review" fill={C.review} />
          <Bar dataKey="audit" stackId="a" name="Audit" fill={C.audit} radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export default function Dashboard() {
  const { data: d, error, loading } = useAsync<any>(() => api('/dashboard/metrics'), [])
  if (loading) return <Spinner />
  if (error) return <ErrorBox error={error} />
  const bl = d.pending.by_lane
  const ta = d.turnaround_assumption_days
  const all = d.all_time
  const weighted = all.fast_track_share * ta.fast_track + (1 - all.fast_track_share) * ((ta.review + ta.audit) / 2)
  const lanes: [string, string, string][] = [
    ['fast_track', 'Ready to fast-track', 'can be paid quickly'],
    ['review', 'Officer review', 'with specific items to check'],
    ['audit', 'Audit', 'with evidence packs ready'],
  ]
  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" sub="500 synthetic taxpayers over 24 months. Turnaround figures are assumptions until pilot data replaces them." />

      {/* the queue today, by lane */}
      <section className="bg-white rounded-xl border border-line p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">Awaiting a decision</h2>
          <p className="text-sm text-muted"><span className="num font-semibold text-ink">{d.pending.claims}</span> claims worth <span className="num font-semibold text-ink">{Mshort(d.pending.value)}</span></p>
        </div>
        <div className="mt-4 flex h-2.5 rounded-full overflow-hidden" aria-hidden>
          {lanes.map(([k]) => <div key={k} style={{ width: `${((bl[k]?.n ?? 0) / Math.max(d.pending.claims, 1)) * 100}%`, background: LANE_COLOR[k] }} />)}
        </div>
        <div className="mt-6 grid sm:grid-cols-3 gap-6">
          {lanes.map(([k, label, tail]) => (
            <div key={k}>
              <div className="text-sm flex items-center gap-2"><span className="w-2 h-2 rounded-full" style={{ background: LANE_COLOR[k] }} />{label}</div>
              <div className="text-3xl font-semibold num mt-2" style={{ color: LANE_COLOR[k] }}>{bl[k]?.n ?? 0}</div>
              <div className="text-sm text-muted mt-1">{Mshort(bl[k]?.value)} {tail}</div>
            </div>
          ))}
        </div>
      </section>

      {/* outcomes over 24 months - one quiet strip */}
      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-5 px-1">
        {[
          ['Fast-tracked over 24 months', pct(all.fast_track_share), `${all.fast_tracked} claims worth ${Mshort(all.fast_tracked_value)}`],
          ['VAT protected (evidence-based)', Mshort(all.estimated_vat_protected), 'Unsupported, undeclared and duplicate VAT on flagged claims'],
          ['Average turnaround (assumed)', `${weighted.toFixed(0)} days`, `against about ${ta.current_manual_average} days today`],
          ['Officer decisions', String(d.decisions.count), `${d.decisions.followed_recommendation} followed the recommendation`],
        ].map(([l, v, s]) => (
          <div key={l}>
            <dt className="text-sm text-muted">{l}</dt>
            <dd className="text-2xl font-semibold num mt-1">{v}</dd>
            <dd className="text-xs text-faint mt-1 leading-relaxed">{s}</dd>
          </div>
        ))}
      </dl>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="Claims per month"><LaneChart data={d.by_period} /></Card>
        <Card title="Refund value per month"><LaneChart data={d.value_by_period} money /></Card>
      </div>

      <Card title="By sector">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-faint text-left"><tr>
              <th className="py-2 font-normal">Sector</th><th className="text-right font-normal">Claims</th><th className="text-right font-normal">Flagged</th>
              <th className="text-right font-normal">Flag rate</th><th className="text-right font-normal">VAT at risk</th>
            </tr></thead>
            <tbody>{d.by_sector.sort((a: any, b: any) => b.at_risk - a.at_risk).map((s: any) => (
              <tr key={s.sector} className="border-t border-line num"><td className="py-3">{s.sector}</td><td className="text-right">{s.claims}</td><td className="text-right">{s.flagged}</td>
                <td className="text-right">{pct(s.flagged / s.claims)}</td><td className="text-right font-medium">{Mshort(s.at_risk)}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <p className="text-xs text-faint mt-4">Turnaround assumptions in days: fast-track {ta.fast_track}, review {ta.review}, audit {ta.audit}, today about {ta.current_manual_average}. Pilot measurements will replace them.</p>
      </Card>
    </div>
  )
}
