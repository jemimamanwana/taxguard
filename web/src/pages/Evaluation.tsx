import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../lib/api'
import { Mshort, pct, period } from '../lib/format'
import { Card, ErrorBox, LANE_COLOR, PageHeader, Spinner, useAsync } from '../components/ui'

const SCEN: Record<string, string> = {
  normal: 'Ordinary taxpayer, occasional refund', exporter: 'Exporter with zero-rated sales', seasonal: 'Seasonal FMCG wholesaler',
  capital_newbiz: 'New business buying equipment', mne_armslength: 'Multinational subsidiary at arm’s length',
  incomplete_records: 'Exporter with missing records', demo_exporter: 'Demo case 1, exporter', demo_newbiz: 'Demo case 2, new distributor',
  abuse_unsupported: 'Input VAT without invoices', abuse_phantom: 'Phantom supplier invoices', abuse_duplicate: 'Duplicate invoices',
  abuse_reverse_charge: 'Missing reverse-charge VAT', abuse_profit_shift: 'Profit shifting to a low-tax sister', abuse_low_margin: 'Low margin from intra-group buying',
  demo_abuse: 'Demo case 3, retail group',
}

/** One measure, two bars: TaxGuard against the "review the biggest claims" baseline. */
function Compare({ label, help, ours, base, fmt = (x: number) => pct(x) }: { label: string; help: string; ours: number; base: number; fmt?: (x: number) => string }) {
  const top = Math.max(ours, base, 1e-9)
  return (
    <div className="py-5 first:pt-0 last:pb-0 grid md:grid-cols-[16rem_1fr] gap-x-8 gap-y-3">
      <div>
        <div className="font-semibold">{label}</div>
        <div className="text-sm text-muted mt-0.5 leading-relaxed">{help}</div>
      </div>
      <div className="space-y-2 self-center">
        <div className="flex items-center gap-3">
          <div className="flex-1 h-3 bg-paper rounded-full overflow-hidden"><div className="h-full rounded-full bg-brand" style={{ width: `${(ours / top) * 100}%` }} /></div>
          <span className="num font-semibold w-20 text-right">{fmt(ours)}</span><span className="text-xs text-muted w-20">TaxGuard</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex-1 h-3 bg-paper rounded-full overflow-hidden"><div className="h-full rounded-full bg-line-strong" style={{ width: `${(base / top) * 100}%` }} /></div>
          <span className="num text-muted w-20 text-right">{fmt(base)}</span><span className="text-xs text-muted w-20">Baseline</span>
        </div>
      </div>
    </div>
  )
}

export default function Evaluation() {
  const { data: r, error, loading } = useAsync<any>(() => api('/eval/results'), [])
  if (loading) return <Spinner />
  if (error) return <ErrorBox error={error} />
  const m = r.model, b = r.baseline_same_volume, inv = r.invoices
  const ds = r.dataset
  return (
    <div className="space-y-6">
      <PageHeader title="Evidence"
        sub={<>Tested on {ds.claims.toLocaleString()} labelled synthetic claims ({ds.abusive_claims} abusive) from {period(ds.periods.slice(0, 7))} to {period(ds.periods.slice(-7))}.
          The baseline reviews every claim above M {Math.round(b.threshold).toLocaleString()}, so both flag the same {b.flagged} claims.</>} />

      <Card title="TaxGuard against reviewing the biggest claims">
        <div className="divide-y divide-line">
          <Compare label="Precision" help="Of the claims flagged, how many were really abusive." ours={m.precision} base={b.precision} />
          <Compare label="Recall" help="Of all abusive claims, how many were caught." ours={m.recall} base={b.recall} />
          <Compare label="Legitimate refunds fast-tracked" help="Claims with complete records that were paid without delay." ours={r.legit_fast_track_rate_complete_records} base={1 - b.false_positive_rate} />
          <Compare label="Abusive refund value flagged" help={`Out of ${Mshort(r.abusive_value_total)} claimed abusively.`} ours={r.abusive_value_flagged_model} base={r.abusive_value_flagged_baseline} fmt={Mshort} />
        </div>
      </Card>

      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-5 px-1">
        {[
          ['Flags explained in plain language', pct(r.explainability.explained_share), `${r.explainability.flags_fired.toLocaleString()} flags checked`],
          ['Phantom-supplier invoices caught', `${inv.phantom_caught} of ${inv.phantom_invoices}`, `${inv.genuine_flagged_nomatch} genuine invoices wrongly flagged`],
          ['Duplicate invoices caught', `${inv.duplicates_caught} of ${inv.duplicate_invoices}`, `including ${inv.altered_number_caught} with an altered number; ${inv.duplicate_false_alarms} false alarms`],
          ['Case page response', `${r.performance.case_view.median_ms} ms`, `median; p95 ${r.performance.case_view.p95_ms} ms on one laptop`],
        ].map(([l, v, s]) => (
          <div key={l}><dt className="text-sm text-muted">{l}</dt><dd className="text-2xl font-semibold num mt-1">{v}</dd><dd className="text-xs text-faint mt-1 leading-relaxed">{s}</dd></div>
        ))}
      </dl>

      <div className="grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6">
        <Card title="Choosing the review threshold">
          <p className="text-sm text-muted -mt-1 mb-4">Raising the threshold flags fewer claims: precision holds, recall falls. TaxGuard uses 15.</p>
          <div className="h-64">
            <ResponsiveContainer>
              <LineChart data={r.threshold_sweep} margin={{ left: 0, right: 8, top: 4 }}>
                <CartesianGrid stroke="#eef1f5" vertical={false} />
                <XAxis dataKey="threshold" tick={{ fontSize: 11, fill: '#8a96a8' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v: number) => pct(v)} tick={{ fontSize: 11, fill: '#8a96a8' }} width={44} axisLine={false} tickLine={false} domain={[0, 1]} />
                <Tooltip formatter={(v: number) => pct(v, 1)} labelFormatter={(t: number) => `Threshold ${t}`} />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
                <ReferenceLine x={15} stroke="#0a2a8c" strokeDasharray="3 3" />
                <Line dataKey="precision" name="Precision" stroke="#0a2a8c" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line dataKey="recall" name="Recall" stroke={LANE_COLOR.audit} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line dataKey="legit_fast_track_rate" name="Legitimate fast-tracked" stroke={LANE_COLOR.fast_track} strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Known limitations">
          <ul className="text-sm text-muted space-y-3 leading-relaxed">
            <li>The data is synthetic and we designed its abuse patterns, so real-world results will be lower. A shadow pilot is the real test.</li>
            <li>Thresholds were tuned on this same data. They need re-calibrating on pilot data.</li>
            <li>The supplier check needs invoice-level sales listings or e-invoicing; return totals alone are weaker.</li>
            <li>Small input-VAT inflation (under a 10% gap) is the main miss: {r.errors.false_negatives_by_scenario.abuse_unsupported ?? 0} claims.</li>
            <li>{r.records_requested.claims} legitimate claims went to review only to request missing records. Counting them, precision is {pct(r.model_incl_records_requests.precision)}.</li>
          </ul>
        </Card>
      </div>

      <Card title="Where each kind of claim lands">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-faint text-left"><tr>
              <th className="py-2 font-normal">Scenario</th><th className="text-right font-normal">Claims</th><th className="font-normal pl-8 w-1/2">Lanes</th>
            </tr></thead>
            <tbody>{Object.entries(r.by_scenario).sort((a: any, b: any) => a[1].abusive - b[1].abusive).map(([k, v]: any) => (
              <tr key={k} className="border-t border-line">
                <td className="py-3">{SCEN[k] ?? k}{v.abusive > 0.5 && <span className="text-xs text-audit ml-2">abusive</span>}</td>
                <td className="text-right num text-muted">{v.claims}</td>
                <td className="pl-8">
                  <div className="flex h-2 rounded-full overflow-hidden bg-paper" title={`Fast-track ${pct(v.fast_track)}, review ${pct(v.review)}, audit ${pct(v.audit)}`}>
                    <div style={{ width: pct(v.fast_track, 1), background: LANE_COLOR.fast_track }} />
                    <div style={{ width: pct(v.review, 1), background: LANE_COLOR.review }} />
                    <div style={{ width: pct(v.audit, 1), background: LANE_COLOR.audit }} />
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="text-xs text-faint mt-4">Bars show the share of each scenario's claims sent to fast-track (green), officer review (ochre) and audit (red).
          {r.ocr ? ` Invoice reading: ${pct(r.ocr.field_accuracy, 1)} field accuracy on ${r.ocr.images} images.` : ' Invoice-reading accuracy is added once eval/ocr_eval.py runs with an API key.'}</p>
      </Card>
    </div>
  )
}
