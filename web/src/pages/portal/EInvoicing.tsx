import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Plus, Printer, Trash2 } from 'lucide-react'
import { useT } from '../../lib/i18n'
import { api } from '../../lib/api'
import { M } from '../../lib/format'
import { Btn, Card, Chip, ErrorBox, Modal, Spinner, useAsync } from '../../components/ui'
import { Field, inputCls, PageTitle, Success } from './fields'

type Line = { description: string; quantity: number; unit_price: number; vat_rate: number; net: number; vat: number; gross: number }
type Inv = { number: string; buyer_name: string; buyer_tin: string | null; issue_date: string; lines: Line[]; subtotal: number; vat: number; total: number; code: string; status: string }
type Data = { seller: { tin: string; name: string; town: string }; einvoices: Inv[] }

// Sesotho labels: draft translations.
const T = {
  en: {
    title: 'E-Invoicing (Lekuka)', sub: 'Issue an e-invoice. RSL works out the totals and gives every invoice a verification code that the buyer and RSL can check.',
    new: 'New e-invoice', buyer: 'Buyer name', buyerTin: 'Buyer TIN (if VAT registered)', date: 'Invoice date',
    item: 'Item', qty: 'Qty', price: 'Unit price', rate: 'VAT', addLine: 'Add item', remove: 'Remove item',
    subtotal: 'Subtotal', vat: 'VAT', total: 'Total', issue: 'Issue invoice', issued: 'Invoice issued:',
    list: 'Issued invoices', none: 'No invoices yet.', view: 'View', cancel: 'Cancel invoice', confirmCancel: 'Cancel this invoice? It stays on record as cancelled.',
    print: 'Print', code: 'Verification code', seller: 'Seller', cancelled: 'Cancelled',
  },
  st: {
    title: 'Li-invoice tsa Elektroniki (Lekuka)', sub: 'Ntša invoice ea elektroniki. RSL e bala kakaretso ’me e fa invoice e ’ngoe le e ’ngoe khoutu ea netefatso.',
    new: 'Invoice e ncha', buyer: 'Lebitso la moreki', buyerTin: 'TIN ea moreki (haeba a ngolisitsoe VAT)', date: 'Letsatsi la invoice',
    item: 'Ntho', qty: 'Palo', price: 'Theko ea e le ’ngoe', rate: 'VAT', addLine: 'Kenya ntho', remove: 'Tlosa ntho',
    subtotal: 'Kakaretso pele ho VAT', vat: 'VAT', total: 'Kakaretso', issue: 'Ntša invoice', issued: 'Invoice e ntšitsoe:',
    list: 'Li-invoice tse ntšitsoeng', none: 'Ha ho li-invoice hajoale.', view: 'Sheba', cancel: 'Hlakola invoice', confirmCancel: 'Hlakola invoice ena? E tla lula e ngotsoe e hlakotsoe.',
    print: 'Hatisa', code: 'Khoutu ea netefatso', seller: 'Morekisi', cancelled: 'E hlakotsoe',
  },
}

const blank = () => ({ description: '', quantity: '1', unit_price: '', vat_rate: '0.15' })
const r2 = (x: number) => Math.round(x * 100) / 100

export default function EInvoicing() {
  const t = useT(T)
  const data = useAsync<Data>(() => api('/portal/einvoices'), [])
  const [buyer, setBuyer] = useState({ name: '', tin: '' })
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [lines, setLines] = useState([blank()])
  const [err, setErr] = useState<unknown>(null)
  const [done, setDone] = useState<string | null>(null)
  const [view, setView] = useState<Inv | null>(null)
  const [busy, setBusy] = useState(false)

  const calc = lines.map(l => { const net = r2((Number(l.quantity) || 0) * (Number(l.unit_price) || 0)); return { net, vat: r2(net * Number(l.vat_rate)) } })
  const sub = r2(calc.reduce((s, c) => s + c.net, 0)), vat = r2(calc.reduce((s, c) => s + c.vat, 0))
  const valid = buyer.name.trim().length >= 2 && sub > 0 && lines.every(l => l.description.trim() && Number(l.quantity) > 0 && Number(l.unit_price) >= 0) && /^[0-9-]*$/.test(buyer.tin)
  const setLine = (i: number, k: keyof ReturnType<typeof blank>, v: string) => setLines(ls => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)))

  async function issue() {
    setErr(null); setDone(null); setBusy(true)
    try {
      const r = await api<Inv>('/portal/einvoices', {
        method: 'POST',
        json: { buyer_name: buyer.name, buyer_tin: buyer.tin || null, issue_date: date,
          lines: lines.map(l => ({ description: l.description, quantity: Number(l.quantity), unit_price: Number(l.unit_price), vat_rate: Number(l.vat_rate) })) },
      })
      setDone(r.number); setBuyer({ name: '', tin: '' }); setLines([blank()]); data.reload(); setView(r)
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  async function cancel(n: string) {
    if (!window.confirm(t.confirmCancel)) return
    try { const r = await api<Inv>(`/portal/einvoices/${encodeURIComponent(n)}/cancel`, { method: 'POST' }); data.reload(); setView(r) } catch (e) { setErr(e) }
  }

  return (
    <>
      <PageTitle title={t.title} sub={t.sub} />
      {data.loading && !data.data ? <Spinner /> : <ErrorBox error={data.error} />}
      {data.data && (
        <Card title={t.new}>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label={t.buyer}><input className={inputCls} maxLength={160} value={buyer.name} onChange={e => setBuyer({ ...buyer, name: e.target.value })} /></Field>
            <Field label={t.buyerTin}><input className={`${inputCls} num`} maxLength={16} inputMode="numeric" value={buyer.tin} onChange={e => setBuyer({ ...buyer, tin: e.target.value })} /></Field>
            <Field label={t.date}><input type="date" className={inputCls} max={new Date().toISOString().slice(0, 10)} value={date} onChange={e => setDate(e.target.value)} /></Field>
          </div>
          <div className="mt-4 space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-[1fr_auto] sm:grid-cols-[2fr_70px_110px_80px_100px_auto] gap-2 items-end rounded-lg bg-paper p-2">
                <Field label={t.item} className="col-span-2 sm:col-span-1"><input className={inputCls} maxLength={200} value={l.description} onChange={e => setLine(i, 'description', e.target.value)} /></Field>
                <div className="col-span-2 grid grid-cols-3 gap-2 sm:contents">
                  <Field label={t.qty}><input className={`${inputCls} num`} inputMode="decimal" value={l.quantity} onChange={e => setLine(i, 'quantity', e.target.value)} /></Field>
                  <Field label={t.price}><input className={`${inputCls} num`} inputMode="decimal" value={l.unit_price} onChange={e => setLine(i, 'unit_price', e.target.value)} /></Field>
                  <Field label={t.rate}>
                    <select className={inputCls} value={l.vat_rate} onChange={e => setLine(i, 'vat_rate', e.target.value)}>
                      {['0.15', '0.1', '0.09', '0'].map(r => <option key={r} value={r}>{Number(r) * 100}%</option>)}
                    </select>
                  </Field>
                </div>
                <div className="text-sm num text-right pb-2 sm:pb-2.5">{M(calc[i].net + calc[i].vat, 2)}</div>
                <button aria-label={t.remove} disabled={lines.length === 1} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))}
                  className="mb-1 p-2 rounded text-muted hover:text-audit hover:bg-white disabled:opacity-30"><Trash2 size={16} /></button>
              </div>
            ))}
            {lines.length < 50 && <Btn tone="ghost" onClick={() => setLines(ls => [...ls, blank()])}><Plus size={15} />{t.addLine}</Btn>}
          </div>
          <dl className="mt-3 ml-auto max-w-xs text-sm space-y-0.5">
            <div className="flex justify-between"><dt className="text-muted">{t.subtotal}</dt><dd className="num">{M(sub, 2)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{t.vat}</dt><dd className="num">{M(vat, 2)}</dd></div>
            <div className="flex justify-between font-semibold"><dt>{t.total}</dt><dd className="num text-brand">{M(r2(sub + vat), 2)}</dd></div>
          </dl>
          <div className="mt-3 space-y-2">
            <ErrorBox error={err} />
            {done && <Success>{t.issued} <b className="num">{done}</b></Success>}
            <Btn onClick={issue} disabled={!valid || busy}>{t.issue}</Btn>
          </div>
        </Card>
      )}
      {data.data && (
        <Card title={t.list} pad={false}>
          {data.data.einvoices.length === 0 ? <p className="p-4 text-sm text-muted">{t.none}</p> : (
            <ul>
              {data.data.einvoices.map(e => (
                <li key={e.number} className="flex flex-wrap items-center justify-between gap-2 border-b border-line last:border-0 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold num">{e.number} {e.status === 'cancelled' && <Chip tone="risk">{t.cancelled}</Chip>}</div>
                    <div className="text-xs text-muted truncate">{e.issue_date} · {e.buyer_name}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`num text-sm ${e.status === 'cancelled' ? 'line-through text-muted' : ''}`}>{M(e.total, 2)}</span>
                    <Btn tone="ghost" onClick={() => setView(e)}>{t.view}</Btn>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      <Modal open={!!view} onClose={() => setView(null)} title={view?.number ?? ''}>
        {view && data.data && <InvoiceDoc inv={view} seller={data.data.seller} t={t} onCancel={() => cancel(view.number)} />}
      </Modal>
    </>
  )
}

function InvoiceDoc({ inv, seller, t, onCancel }: { inv: Inv; seller: Data['seller']; t: typeof T.en; onCancel: () => void }) {
  const [qr, setQr] = useState<string | null>(null)
  useEffect(() => {
    QRCode.toDataURL(`LEKUKA|${inv.number}|${inv.code}|${inv.total.toFixed(2)}`, { margin: 1, width: 132 }).then(setQr).catch(() => setQr(null))
  }, [inv])
  return (
    <div>
      <div className="print-full space-y-3 text-sm">
        <div className="flex justify-between gap-4">
          <div>
            <div className="text-xs text-muted">{t.seller}</div>
            <div className="font-semibold">{seller.name}</div>
            <div className="text-xs text-muted num">TIN {seller.tin}{seller.town ? ` · ${seller.town}` : ''}</div>
            <div className="mt-2 text-xs text-muted">{t.buyer}</div>
            <div className="font-semibold">{inv.buyer_name}</div>
            {inv.buyer_tin && <div className="text-xs text-muted num">TIN {inv.buyer_tin}</div>}
            <div className="mt-2 text-xs text-muted">{t.date}: <span className="num">{inv.issue_date}</span></div>
          </div>
          <div className="text-center shrink-0">
            {qr && <img src={qr} alt={`${t.code} ${inv.code}`} width={132} height={132} />}
            <div className="text-[11px] text-muted">{t.code}</div>
            <div className="font-mono font-semibold tracking-wider">{inv.code}</div>
          </div>
        </div>
        {inv.status === 'cancelled' && <div className="rounded bg-audit-soft text-audit font-semibold text-center py-1">{t.cancelled.toUpperCase()}</div>}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-paper text-xs text-muted text-left"><tr><th className="px-2 py-1.5">{t.item}</th><th className="px-2 py-1.5 text-right">{t.qty}</th><th className="px-2 py-1.5 text-right">{t.price}</th><th className="px-2 py-1.5 text-right">{t.rate}</th><th className="px-2 py-1.5 text-right">{t.total}</th></tr></thead>
            <tbody>
              {inv.lines.map((l, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="px-2 py-1.5">{l.description}</td><td className="px-2 py-1.5 text-right num">{l.quantity}</td>
                  <td className="px-2 py-1.5 text-right num whitespace-nowrap">{M(l.unit_price, 2)}</td><td className="px-2 py-1.5 text-right num">{l.vat_rate * 100}%</td>
                  <td className="px-2 py-1.5 text-right num whitespace-nowrap">{M(l.gross, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="ml-auto max-w-xs space-y-0.5">
          <div className="flex justify-between"><dt className="text-muted">{t.subtotal}</dt><dd className="num">{M(inv.subtotal, 2)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">{t.vat}</dt><dd className="num">{M(inv.vat, 2)}</dd></div>
          <div className="flex justify-between font-semibold"><dt>{t.total}</dt><dd className="num">{M(inv.total, 2)}</dd></div>
        </dl>
      </div>
      <div className="no-print mt-4 flex flex-wrap gap-2">
        <Btn tone="ghost" onClick={() => window.print()}><Printer size={15} />{t.print}</Btn>
        {inv.status !== 'cancelled' && <Btn tone="audit" onClick={onCancel}>{t.cancel}</Btn>}
      </div>
    </div>
  )
}
