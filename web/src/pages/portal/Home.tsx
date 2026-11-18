import { Link, useOutletContext } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useLang, useT } from '../../lib/i18n'
import { M } from '../../lib/format'
import { ErrorBox, Spinner, type useAsync } from '../../components/ui'
import { SERVICES } from './services'
import type { PortalOverview } from '../Portal'

const T = {
  en: { help: 'How can we Help you!', lastReturn: 'Last VAT return', payable: 'payable', refundable: 'refundable', open: 'open requests', answered: 'replies from RSL', invoices: 'e-invoices issued', due: 'returns to file', overdue: 'overdue' },
  st: { help: 'Re ka u thusa joang!', lastReturn: 'Poleloana ea ho qetela ea VAT', payable: 'e lokelang ho lefuoa', refundable: 'e lokelang ho khutlisoa', open: 'likopo tse bulehileng', answered: 'likarabo tse tsoang RSL', invoices: 'li-invoice tse ntšitsoeng', due: 'lipoleloana tse lokelang ho faeloa', overdue: 'tse fetileng nako' },
}

export default function PortalHome() {
  const ov = useOutletContext<ReturnType<typeof useAsync<PortalOverview | null>>>()
  const t = useT(T)
  const { lang } = useLang()
  const d = ov.data

  return (
    <>
      {ov.loading && !d ? <Spinner /> : <ErrorBox error={ov.error} />}
      {d && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Tile label={t.lastReturn} value={d.last_return ? M(Math.abs(d.last_return.net_vat)) : '—'}
            sub={d.last_return ? `${d.last_return.period} · ${d.last_return.net_vat >= 0 ? t.payable : t.refundable}` : ''} />
          <Tile label={t.open} value={String(d.open_requests)} />
          <Link to="/portal/returns" className="block"><Tile label={t.due} value={String(d.returns_due)} sub={d.returns_overdue ? `${d.returns_overdue} ${t.overdue}` : ''} alert={d.returns_overdue > 0} /></Link>
          <Tile label={t.answered} value={String(d.answered_requests)} />
        </div>
      )}
      <h1 className="text-2xl font-bold text-brand pt-2">{t.help}</h1>
      <ul className="grid gap-2 sm:grid-cols-2">
        {SERVICES.map(s => (
          <li key={s.key}>
            <Link to={`/portal/${s.key}`} className="flex items-center gap-3 rounded-lg border border-line bg-white p-3 shadow-sm hover:border-brand focus-visible:border-brand">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-white"><s.icon size={21} aria-hidden /></span>
              <span className="flex-1 min-w-0">
                <span className="block font-semibold">{s.label[lang]}</span>
                <span className="block text-xs text-muted leading-snug">{s.blurb[lang]}</span>
              </span>
              <ChevronRight size={18} className="text-muted shrink-0" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}

function Tile({ label, value, sub, alert }: { label: string; value: string; sub?: string; alert?: boolean }) {
  return (
    <div className={`h-full bg-white rounded-lg border border-line border-l-4 px-3 py-2 ${alert ? "border-l-audit" : "border-l-brand"}`}>
      <div className="text-[11px] text-muted leading-tight">{label}</div>
      <div className="text-lg font-semibold num">{value}</div>
      {sub && <div className={`text-[11px] ${alert ? "font-semibold text-audit" : "text-muted"}`}>{sub}</div>}
    </div>
  )
}
