import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlertTriangle, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Download, FilePenLine, Pencil, Plus, Printer,
  RefreshCw, RotateCcw, Save, Search, Send, Trash2, Upload, X,
} from 'lucide-react'
import { useT } from '../../lib/i18n'
import { api, session } from '../../lib/api'
import { ErrorBox, Modal, Spinner, useAsync } from '../../components/ui'
import InvoiceScanner, { type ScanText } from '../../components/InvoiceScanner'
import {
  clearDraft, computeLines, download, fromCsv, loadDraft, money, r2, saveDraft, toCsv, vatOf,
  type Header, type Meta, type Row, type TxType,
} from './efiling'
import { StatusPill } from './Returns'

type Filing = { version: number; nil: boolean; schedule: (Omit<Row, 'key'> & { vat: number })[]; lines: Record<string, { amount: number; vat: number }>; output_vat: number; input_vat: number; net_vat: number; receipt: string; claim_id: number | null; filed_at: string }
type Legacy = { output_vat: number; input_vat: number; net_vat: number; filed_on: string; standard_sales: number; zero_rated_sales: number; receipt: string }
type ReturnData = { header: Header; status: 'FILED' | 'UNFILED'; filing: Filing | null; legacy: Legacy | null; versions: { version: number; receipt: string; filed_at: string; net_vat: number }[] }
type FileResult = { receipt: string; version: number; period: string; nil: boolean; net_vat: number; output_vat: number; input_vat: number; refund: number; claim_id: number | null; warnings: string[]; filed_at: string }

// Sesotho: draft translations - native-speaker review needed. Transaction types and line names stay as on the RSL form.
const T = {
  en: {
    back: 'E-File', submit: 'Submit', nil: 'Submit nil return', upload: 'Upload', download: 'Download', amend: 'Amend return', print: 'Print', cancelAmend: 'Cancel amendment',
    tabReturn: 'VAT Return', tabSchedule: 'VAT Schedule',
    tin: 'TIN', legal: 'Legal Name', phys: 'Physical Address', postal: 'Postal Address', vatNo: 'VAT Number', district: 'District', period: 'Period', taxType: 'Tax Type', version: 'Version',
    imports: 'Imported goods and services', impNone: 'No imported goods or services on the schedule.', impOther: 'Value of Imported Goods (Other)',
    date: 'Date', company: 'Company Code', supplier: 'Supplier Name', invoice: 'Invoice Number', type: 'Type', foreign: 'Foreign Amount', goods: 'Goods Amount', services: 'Services Amount',
    lines: 'Return lines', line: 'Return Line', lineName: 'Line Name', amount: 'Amount', vat: 'VAT', auto: 'Calculated from the VAT Schedule. You cannot type in these lines.',
    payable: 'VAT payable', refundable: 'VAT refundable', nothing: 'Nothing to pay', filedOn: 'Filed', receipt: 'Receipt',
    legacyNote: 'This return was filed before the online schedule. Only the totals are shown. Choose Amend return to file a corrected version with a full schedule.',
    precheck: 'Before you submit', okDup: 'No repeated invoices', dup: (n: number) => `${n} invoice number${n > 1 ? 's appear' : ' appears'} more than once for the same VAT number`,
    refundNote: 'This return claims a refund. RSL checks refunds against supplier declarations and may ask for invoice photos.',
    draft: 'Draft saved on this device', records: (n: number) => `${n} record${n === 1 ? '' : 's'}`,
    colDate: 'Date', colVat: 'VAT Number', colName: 'Name of Supplier/Customer', colInv: 'Invoice Number', colDesc: 'Description', colTx: 'Transaction', colExcl: 'Amount Exclusive', colIncl: 'Amount Inclusive',
    noRecords: 'No records to view', pageOf: (a: number, b: number) => `Page ${a} of ${b}`, view: (a: number, b: number, n: number) => `View ${a} – ${b} of ${n}`,
    add: 'Add', edit: 'Edit', del: 'Delete', search: 'Search', refresh: 'Refresh', searchPh: 'Search the schedule…', pickRow: 'Select a record first',
    addTitle: 'Add Record', editTitle: 'Edit Record', name: 'Name of Supplier/Customer', desc: 'Description', tx: 'Transaction', excl: 'Amount Exclusive', save: 'Submit', cancel: 'Cancel', choose: 'Choose…',
    required: 'Fill in all the fields marked *', amountPos: 'Amount must be more than 0', dateIn: (a: string, b: string) => `Date must be between ${a} and ${b}`,
    dupWarn: 'This invoice number is already on the schedule for the same VAT number. Add it anyway?',
    confirmTitle: 'Submit VAT return', confirmNil: 'Submit nil return',
    nilText: 'A nil return tells RSL you had no sales and no purchases in this period. Any records on the schedule will not be filed.',
    declare: 'I declare that the information in this return is true, correct and complete.',
    output: 'Output VAT', input: 'Input VAT', net: 'Net VAT', submitting: 'Submitting…',
    doneTitle: 'Return filed', doneText: 'Your VAT return has been received.', claimMade: (id: number) => `Refund claim #${id} has been created and is being checked.`,
    addPhotos: 'Add invoice photos now', backToList: 'Back to E-File', close: 'Close',
    uploadDone: (n: number) => `${n} record${n === 1 ? '' : 's'} added from the file.`, uploadErr: 'Some lines were skipped:', replaceAsk: 'Replace the records already on the schedule? Choose Cancel to add to them instead.',
    notReady: 'This period has not ended yet.', addInv: 'Add invoice photos',
    scan: { pick: 'Choose a photo', camera: 'Take photo of invoice', reading: 'Reading your invoice…', attach: 'Add to claim', checks: 'Checks', fields: 'What we read' } as ScanText,
  },
  st: {
    back: 'E-File', submit: 'Romela', nil: 'Romela poleloana ea lefeela', upload: 'Kenya faele', download: 'Jarolla', amend: 'Fetola poleloana', print: 'Hatisa', cancelAmend: 'Hlakola phetoho',
    tabReturn: 'Poleloana ea VAT', tabSchedule: 'Lenane la VAT',
    tin: 'TIN', legal: 'Lebitso la molao', phys: 'Aterese ea sebaka', postal: 'Aterese ea poso', vatNo: 'Nomoro ea VAT', district: 'Setereke', period: 'Nako', taxType: 'Mofuta oa lekhetho', version: 'Phetolelo',
    imports: 'Thepa le litšebeletso tse kenngoeng ka ntle', impNone: 'Ha ho thepa e kenngoeng ka ntle lenaneng.', impOther: 'Boleng ba thepa e kenngoeng (Tse ling)',
    date: 'Letsatsi', company: 'Khoutu ea khamphani', supplier: 'Lebitso la morekisi', invoice: 'Nomoro ea invoice', type: 'Mofuta', foreign: 'Chelete ea kantle', goods: 'Thepa', services: 'Litšebeletso',
    lines: 'Mela ea poleloana', line: 'Mola', lineName: 'Lebitso la mola', amount: 'Chelete', vat: 'VAT', auto: 'E baloa ho tsoa Lenaneng la VAT. U ke ke ua ngola meleng ena.',
    payable: 'VAT e lokelang ho lefuoa', refundable: 'VAT e lokelang ho khutlisoa', nothing: 'Ha ho letho la ho lefa', filedOn: 'E faetsoe', receipt: 'Rasiti',
    legacyNote: 'Poleloana ena e faetsoe pele ho lenane la inthanete. Ho bontšoa kakaretso feela. Khetha Fetola poleloana ho faela phetolelo e nang le lenane le feletseng.',
    precheck: 'Pele u romela', okDup: 'Ha ho li-invoice tse phetoang', dup: (n: number) => `Li-invoice tse ${n} li hlaha habeli bakeng sa nomoro e le ’ngoe ea VAT`,
    refundNote: 'Poleloana ena e kopa tefo. RSL e bapisa litefo le seo barekisi ba se phatlalalitseng ’me e ka kopa lifoto tsa li-invoice.',
    draft: 'Moralo o bolokiloe sesebelisoa sena', records: (n: number) => `Lirekoto tse ${n}`,
    colDate: 'Letsatsi', colVat: 'Nomoro ea VAT', colName: 'Lebitso la morekisi/moreki', colInv: 'Nomoro ea invoice', colDesc: 'Tlhaloso', colTx: 'Mofuta oa khoebo', colExcl: 'Chelete ntle le VAT', colIncl: 'Chelete le VAT',
    noRecords: 'Ha ho lirekoto', pageOf: (a: number, b: number) => `Leqephe ${a} ho ${b}`, view: (a: number, b: number, n: number) => `${a} – ${b} ho ${n}`,
    add: 'Kenya', edit: 'Fetola', del: 'Hlakola', search: 'Batla', refresh: 'Nchafatsa', searchPh: 'Batla lenaneng…', pickRow: 'Khetha rekoto pele',
    addTitle: 'Kenya Rekoto', editTitle: 'Fetola Rekoto', name: 'Lebitso la morekisi/moreki', desc: 'Tlhaloso', tx: 'Mofuta oa khoebo', excl: 'Chelete ntle le VAT', save: 'Romela', cancel: 'Hlakola', choose: 'Khetha…',
    required: 'Tlatsa libaka tsohle tse nang le *', amountPos: 'Chelete e lokela ho feta 0', dateIn: (a: string, b: string) => `Letsatsi le lokela ho ba pakeng tsa ${a} le ${b}`,
    dupWarn: 'Nomoro ena ea invoice e se e le lenaneng bakeng sa nomoro e tšoanang ea VAT. E kenye leha ho le joalo?',
    confirmTitle: 'Romela poleloana ea VAT', confirmNil: 'Romela poleloana ea lefeela',
    nilText: 'Poleloana ea lefeela e bolella RSL hore ha ua ka ua rekisa kapa ua reka letho nakong ena. Lirekoto tse lenaneng li ke ke tsa faeloa.',
    declare: 'Ke phatlalatsa hore lintlha tse poleloaneng ena ke ’nete, li nepahetse ebile li feletse.',
    output: 'VAT ea thekiso', input: 'VAT ea theko', net: 'VAT e setseng', submitting: 'Re romela…',
    doneTitle: 'Poleloana e faetsoe', doneText: 'Poleloana ea hau ea VAT e amohetsoe.', claimMade: (id: number) => `Kopo ea tefo #${id} e entsoe ’me e ntse e hlahlojoa.`,
    addPhotos: 'Kenya lifoto tsa li-invoice joale', backToList: 'Khutlela ho E-File', close: 'Koala',
    uploadDone: (n: number) => `Lirekoto tse ${n} li kentsoe ho tsoa faeleng.`, uploadErr: 'Mela e meng e tlotsoe:', replaceAsk: 'Nkela lirekoto tse seng li le teng sebaka? Khetha Cancel ho li eketsa.',
    notReady: 'Nako ena ha e so fele.', addInv: 'Kenya lifoto tsa li-invoice',
    scan: { pick: 'Khetha foto', camera: 'Nka foto ea invoice', reading: 'Re bala invoice ea hau…', attach: 'Kenya kopong', checks: 'Litlhahlobo', fields: 'Seo re se balileng' } as ScanText,
  },
}
type TT = typeof T.en

const actionBtn = 'inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold uppercase tracking-wide transition disabled:cursor-not-allowed disabled:opacity-40'
const PAGE = 10

export default function VatReturn() {
  const { period = '' } = useParams()
  const t = useT(T)
  const tin = session.user()?.tin ?? ''
  const meta = useAsync<Meta>(() => api('/portal/vat/meta'), [])
  const data = useAsync<ReturnData>(() => api(`/portal/vat/returns/${period}`), [period])
  const [tab, setTab] = useState<'return' | 'schedule'>('return')
  const [amending, setAmending] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [ready, setReady] = useState(false)
  const [confirm, setConfirm] = useState<null | 'submit' | 'nil'>(null)
  const [result, setResult] = useState<FileResult | null>(null)
  const [scanFor, setScanFor] = useState<number | null>(null)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: ReactNode } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const types = useMemo(() => Object.fromEntries((meta.data?.transaction_types ?? []).map(x => [x.id, x])) as Record<string, TxType>, [meta.data])
  const d = data.data
  const filed = d?.status === 'FILED'
  const editing = !!d && (!filed || amending)
  const start = d?.header.period_label.split(' – ')[0] ?? ''
  const end = d?.header.period_label.split(' – ')[1] ?? ''

  // load the schedule: draft (editing) or what was filed (viewing / starting an amendment)
  useEffect(() => {
    if (!d || !meta.data) return
    const filedRows: Row[] = (d.filing?.schedule ?? []).map(s => ({ key: crypto.randomUUID(), date: s.date, vat_number: s.vat_number, name: s.name, invoice_number: s.invoice_number, description: s.description, type_id: s.type_id, amount_excl: s.amount_excl }))
    if (editing) setRows(loadDraft(tin, period) ?? filedRows)
    else setRows(filedRows)
    setReady(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, meta.data, amending])

  useEffect(() => { if (ready && editing) saveDraft(tin, period, rows) }, [rows, ready, editing, tin, period])

  const calc = useMemo(() => computeLines(rows, types), [rows, types])
  const shownLines = editing ? calc.lines : (d?.filing?.lines ?? calc.lines)
  const net = editing ? calc.net : (d?.filing?.net_vat ?? d?.legacy?.net_vat ?? 0)
  const dupCount = useMemo(() => {
    const seen = new Map<string, number>()
    rows.forEach(r => { const k = `${r.invoice_number.toLowerCase()}|${r.vat_number.toLowerCase()}`; seen.set(k, (seen.get(k) ?? 0) + 1) })
    return [...seen.values()].filter(n => n > 1).length
  }, [rows])

  if (data.loading && !d) return <Spinner />
  if (data.error) return <><BackLink t={t} /><ErrorBox error={data.error} /></>
  if (!d || !meta.data) return <Spinner />
  const h = d.header
  const nextVersion = editing ? (filed ? h.version + 1 : 1) : h.version

  function onUpload(file: File) {
    file.text().then(text => {
      const { rows: got, errors } = fromCsv(text, meta.data!.transaction_types, start, end)
      if (got.length) setRows(prev => (prev.length && window.confirm(t.replaceAsk) ? got : [...prev, ...got]))
      setNotice({ tone: errors.length ? 'warn' : 'ok', text: <>{t.uploadDone(got.length)}{errors.length > 0 && <><br />{t.uploadErr}<ul className="mt-1 list-disc pl-5">{errors.slice(0, 8).map(e => <li key={e}>{e}</li>)}</ul>{errors.length > 8 && `+${errors.length - 8} more`}</>}</> })
      setTab('schedule')
    })
  }

  function onFiled(r: FileResult) {
    clearDraft(tin, period)
    setConfirm(null); setAmending(false); setResult(r); data.reload()
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <BackLink t={t} />
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold">
            {h.tax_type} <span className="text-muted num text-lg">{period}</span>
            <StatusPill status={amending ? 'UNFILED' : d.status} t={{ overdue: 'OVERDUE' }} />
          </h1>
        </div>
      </div>

      {/* RSL action bar */}
      <div className="no-print flex flex-wrap gap-2 rounded-xl border border-line bg-white p-2">
        {editing ? (
          <>
            <button className={`${actionBtn} bg-brand text-white hover:bg-brand-dark`} disabled={!rows.length} onClick={() => setConfirm('submit')}><Send size={14} />{t.submit}</button>
            <button className={`${actionBtn} bg-white text-brand ring-1 ring-brand/40 hover:bg-brand-soft`} onClick={() => setConfirm('nil')}><CheckCircle2 size={14} />{t.nil}</button>
            <button className={`${actionBtn} bg-white text-ink ring-1 ring-line hover:bg-paper`} onClick={() => fileRef.current?.click()}><Upload size={14} />{t.upload}</button>
            <button className={`${actionBtn} bg-white text-ink ring-1 ring-line hover:bg-paper`} disabled={!rows.length} onClick={() => download(`vat-schedule-${period}.csv`, toCsv(rows, types))}><Download size={14} />{t.download}</button>
            {amending && <button className={`${actionBtn} ml-auto text-muted hover:text-ink`} onClick={() => { clearDraft(tin, period); setAmending(false) }}><X size={14} />{t.cancelAmend}</button>}
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = '' }} />
          </>
        ) : (
          <>
            <button className={`${actionBtn} bg-brand text-white hover:bg-brand-dark`} onClick={() => { clearDraft(tin, period); setAmending(true); setTab('schedule') }}><FilePenLine size={14} />{t.amend}</button>
            <button className={`${actionBtn} bg-white text-ink ring-1 ring-line hover:bg-paper`} disabled={!rows.length} onClick={() => download(`vat-schedule-${period}-v${h.version}.csv`, toCsv(rows, types))}><Download size={14} />{t.download}</button>
            <button className={`${actionBtn} bg-white text-ink ring-1 ring-line hover:bg-paper`} onClick={() => window.print()}><Printer size={14} />{t.print}</button>
            {(d.filing || d.legacy) && <span className="ml-auto self-center px-2 text-xs text-muted">{t.receipt} <b className="num text-ink">{d.filing?.receipt ?? d.legacy?.receipt}</b> · {t.filedOn} <span className="num">{(d.filing?.filed_at ?? d.legacy?.filed_on ?? '').slice(0, 10)}</span></span>}
          </>
        )}
      </div>

      {notice && (
        <div role="status" className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${notice.tone === 'ok' ? 'bg-fast-soft text-fast' : 'bg-review-soft text-review'}`}>
          <div className="flex-1">{notice.text}</div><button aria-label={t.close} onClick={() => setNotice(null)}><X size={16} /></button>
        </div>
      )}

      {/* tabs */}
      <div role="tablist" className="no-print flex gap-1 border-b border-line">
        {(['return', 'schedule'] as const).map(k => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`-mb-px rounded-t-lg px-4 py-2.5 text-sm font-semibold ${tab === k ? 'bg-brand text-white' : 'text-muted hover:text-ink'}`}>
            {k === 'return' ? t.tabReturn : `${t.tabSchedule} (${rows.length})`}
          </button>
        ))}
      </div>

      {tab === 'return' ? (
        <div className="space-y-4">
          <HeaderBlock h={h} version={nextVersion} t={t} />
          {editing && <PreCheck t={t} dup={dupCount} refund={calc.net < 0} count={rows.length} />}
          {!editing && d.legacy && !d.filing && <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm">{t.legacyNote}</p>}
          <ImportsTable rows={rows} types={types} t={t} />
          <ReturnLines meta={meta.data} lines={!editing && d.legacy && !d.filing ? legacyLines(d.legacy) : shownLines} t={t} />
          <NetBanner net={net} t={t} />
        </div>
      ) : (
        <Schedule rows={rows} setRows={setRows} types={types} txTypes={meta.data.transaction_types} editable={editing} start={start} end={end} t={t} onSaved={() => setNotice(null)} />
      )}

      {confirm && (
        <ConfirmModal kind={confirm} period={period} rows={rows} calc={calc} t={t} onClose={() => setConfirm(null)} onFiled={onFiled} />
      )}
      {result && (
        <Modal open onClose={() => setResult(null)} title={t.doneTitle}>
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-lg bg-fast-soft p-3 text-fast">
              <CheckCircle2 size={22} className="mt-0.5 shrink-0" aria-hidden />
              <div><div className="font-semibold">{t.doneText}</div><div className="mt-0.5">{t.receipt} <b className="num text-ink">{result.receipt}</b></div></div>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              <dt className="text-muted">{t.period}</dt><dd className="num">{result.period}</dd>
              <dt className="text-muted">{t.version}</dt><dd className="num">{result.version}</dd>
              <dt className="text-muted">{t.output}</dt><dd className="num">M {money(result.output_vat)}</dd>
              <dt className="text-muted">{t.input}</dt><dd className="num">M {money(result.input_vat)}</dd>
              <dt className="font-semibold">{result.net_vat < 0 ? t.refundable : result.net_vat > 0 ? t.payable : t.net}</dt><dd className="num font-semibold">M {money(Math.abs(result.net_vat))}</dd>
            </dl>
            {result.warnings.length > 0 && <ul className="list-disc rounded-lg bg-review-soft py-2 pl-7 pr-3 text-review">{result.warnings.map(w => <li key={w}>{w}</li>)}</ul>}
            {result.claim_id && <p className="rounded-lg bg-brand-soft px-3 py-2">{t.claimMade(result.claim_id)}</p>}
            <div className="flex flex-wrap gap-2">
              {result.claim_id && <button className={`${actionBtn} bg-brand text-white hover:bg-brand-dark`} onClick={() => { setScanFor(result.claim_id); setResult(null) }}>{t.addPhotos}</button>}
              <Link to="/portal/returns" className={`${actionBtn} bg-white text-ink ring-1 ring-line hover:bg-paper`}>{t.backToList}</Link>
            </div>
          </div>
        </Modal>
      )}
      <Modal open={scanFor != null} onClose={() => setScanFor(null)} title={`${t.addInv} · #${scanFor}`} wide>
        {scanFor != null && <InvoiceScanner claimId={scanFor} samples text={t.scan} />}
      </Modal>
    </>
  )
}

function BackLink({ t }: { t: TT }) {
  return <Link to="/portal/returns" className="no-print inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ChevronLeft size={15} />{t.back}</Link>
}

function legacyLines(l: Legacy) {
  return { '1': { amount: l.standard_sales, vat: l.output_vat }, '3b': { amount: l.zero_rated_sales, vat: 0 }, '5': { amount: l.standard_sales + l.zero_rated_sales, vat: l.output_vat },
    '9': { amount: 0, vat: l.input_vat }, '10': { amount: 0, vat: l.input_vat }, '11': { amount: 0, vat: l.net_vat } }
}

function RO({ label, value, wide }: { label: string; value: ReactNode; wide?: boolean }) {
  return (
    <label className={`block ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      <span className="block min-h-[2.25rem] rounded-md border border-line bg-paper px-2.5 py-2 text-sm text-ink">{value}</span>
    </label>
  )
}

function HeaderBlock({ h, version, t }: { h: Header; version: number; t: TT }) {
  return (
    <section className="rounded-xl border border-line bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <RO label={t.tin} value={<span className="num">{h.tin}</span>} />
        <RO label={t.legal} value={h.legal_name} wide />
        <RO label={t.phys} value={h.physical_address} />
        <RO label={t.postal} value={h.postal_address} />
        <RO label={t.vatNo} value={<span className="num">{h.vat_number}</span>} />
        <RO label={t.district} value={h.district} />
        <RO label={t.period} value={<span className="num">{h.period_label}</span>} />
        <RO label={t.taxType} value={h.tax_type} />
        <RO label={t.version} value={<span className="num">{version}</span>} />
      </div>
    </section>
  )
}

function PreCheck({ t, dup, refund, count }: { t: TT; dup: number; refund: boolean; count: number }) {
  return (
    <section className="rounded-xl border border-line bg-white p-4">
      <h2 className="text-sm font-semibold">{t.precheck}</h2>
      <ul className="mt-2 space-y-1.5 text-sm">
        <li className="flex items-center gap-2 text-muted"><Save size={15} className="text-brand" aria-hidden />{t.draft} · {t.records(count)}</li>
        <li className={`flex items-center gap-2 ${dup ? 'text-review' : 'text-fast'}`}>{dup ? <AlertTriangle size={15} aria-hidden /> : <CheckCircle2 size={15} aria-hidden />}{dup ? t.dup(dup) : t.okDup}</li>
        {refund && <li className="flex items-start gap-2 text-ink"><AlertTriangle size={15} className="mt-0.5 shrink-0 text-review" aria-hidden />{t.refundNote}</li>}
      </ul>
    </section>
  )
}

function ImportsTable({ rows, types, t }: { rows: Row[]; types: Record<string, TxType>; t: TT }) {
  const imp = rows.filter(r => types[r.type_id]?.imported)
  const other = r2(imp.filter(r => r.type_id === 'imog').reduce((s, r) => s + r.amount_excl, 0))
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-white">
      <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">{t.imports}</h2>
      {imp.length === 0 ? <p className="px-4 py-3 text-sm text-muted">{t.impNone}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-paper text-left text-xs text-muted">
              <tr>{[t.date, t.company, t.supplier, t.invoice, t.type, t.foreign, t.goods, t.services].map((c, i) => <th key={c} className={`px-3 py-2 font-medium ${i >= 5 ? 'text-right' : ''}`}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {imp.map(r => {
                const kind = types[r.type_id].imported
                return (
                  <tr key={r.key} className="border-t border-line">
                    <td className="px-3 py-2 num">{r.date}</td><td className="px-3 py-2 num">{r.vat_number}</td><td className="px-3 py-2">{r.name}</td>
                    <td className="px-3 py-2 num">{r.invoice_number}</td><td className="px-3 py-2 capitalize">{kind}</td>
                    <td className="px-3 py-2 text-right text-muted">—</td>
                    <td className="px-3 py-2 text-right num">{kind === 'goods' ? money(r.amount_excl) : ''}</td>
                    <td className="px-3 py-2 text-right num">{kind === 'services' ? money(r.amount_excl) : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="border-t border-line bg-paper px-4 py-2 text-sm">{t.impOther}: <b className="num">{money(other)}</b></div>
    </section>
  )
}

function ReturnLines({ meta, lines, t }: { meta: Meta; lines: Record<string, { amount: number; vat: number }>; t: TT }) {
  const sections = [...new Set(meta.return_lines.map(l => l.section))]
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-white">
      <div className="border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">{t.lines}</h2>
        <p className="text-xs text-muted">{t.auto}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-brand text-left text-xs uppercase tracking-wide text-white">
            <tr><th className="w-24 px-3 py-2.5">{t.line}</th><th className="px-3 py-2.5">{t.lineName}</th><th className="px-3 py-2.5 text-right">{t.amount}</th><th className="px-3 py-2.5 text-right">{t.vat}</th></tr>
          </thead>
          {sections.map(sec => (
            <tbody key={sec}>
              <tr className="border-t border-line bg-paper">
                <td colSpan={4} className="p-0">
                  <button onClick={() => setClosed(c => ({ ...c, [sec]: !c[sec] }))} aria-expanded={!closed[sec]}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-ink">
                    <ChevronDown size={15} className={`transition-transform ${closed[sec] ? '-rotate-90' : ''}`} aria-hidden />{sec}
                  </button>
                </td>
              </tr>
              {!closed[sec] && meta.return_lines.filter(l => l.section === sec).map(l => {
                const v = lines[l.code] ?? { amount: 0, vat: 0 }
                const strong = !!(l.total || l.calc)
                const isNet = l.calc === 'net'
                return (
                  <tr key={l.code} className={`border-t border-line ${strong ? 'font-semibold' : ''} ${isNet ? (v.vat < 0 ? 'bg-fast-soft/60' : v.vat > 0 ? 'bg-brand-soft/60' : '') : ''}`}>
                    <td className="px-3 py-2 num">{l.code}</td>
                    <td className="px-3 py-2">{l.name}</td>
                    <td className="px-3 py-2 text-right num">{l.calc ? '' : money(v.amount)}</td>
                    <td className="px-3 py-2 text-right num">{money(v.vat)}</td>
                  </tr>
                )
              })}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  )
}

function NetBanner({ net, t }: { net: number; t: TT }) {
  const tone = net < 0 ? 'from-fast to-[#0f6b3a]' : net > 0 ? 'from-brand to-brand-dark' : 'from-muted to-ink'
  return (
    <div className={`flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-gradient-to-r ${tone} px-5 py-4 text-white`}>
      <span className="text-sm font-medium uppercase tracking-wide text-white/85">{net < 0 ? t.refundable : net > 0 ? t.payable : t.nothing}</span>
      <span className="text-3xl font-semibold num">M {money(Math.abs(net))}</span>
    </div>
  )
}

// ---------------------------------------------------------------- VAT Schedule grid + Add Record
function Schedule({ rows, setRows, types, txTypes, editable, start, end, t, onSaved }: {
  rows: Row[]; setRows: (f: (r: Row[]) => Row[]) => void; types: Record<string, TxType>; txTypes: TxType[]; editable: boolean; start: string; end: string; t: TT; onSaved: () => void
}) {
  const [sel, setSel] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [page, setPage] = useState(1)
  const [form, setForm] = useState<null | { mode: 'add' | 'edit'; row: Row }>(null)
  const [hint, setHint] = useState('')

  const shown = rows.filter(r => !q.trim() || `${r.date} ${r.vat_number} ${r.name} ${r.invoice_number} ${r.description} ${types[r.type_id]?.label}`.toLowerCase().includes(q.trim().toLowerCase()))
  const pages = Math.max(1, Math.ceil(shown.length / PAGE))
  const p = Math.min(page, pages)
  const slice = shown.slice((p - 1) * PAGE, p * PAGE)
  const blank = (): Row => ({ key: crypto.randomUUID(), date: end, vat_number: '', name: '', invoice_number: '', description: '', type_id: '', amount_excl: 0 })
  const needRow = (fn: (r: Row) => void) => () => { const r = rows.find(x => x.key === sel); if (r) { setHint(''); fn(r) } else setHint(t.pickRow) }
  const toolBtn = 'inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm text-ink hover:bg-paper disabled:opacity-35'

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-white">
      {showSearch && (
        <div className="border-b border-line p-2">
          <label className="relative block">
            <Search size={15} className="absolute left-2.5 top-2.5 text-muted" aria-hidden />
            <input autoFocus value={q} onChange={e => { setQ(e.target.value); setPage(1) }} placeholder={t.searchPh} aria-label={t.search}
              className="w-full rounded-md border border-line py-1.5 pl-8 pr-3 text-sm outline-none focus:border-brand" />
          </label>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="bg-brand text-left text-xs uppercase tracking-wide text-white">
            <tr>
              {editable && <th className="w-8 px-2 py-2.5" />}
              {[t.colDate, t.colVat, t.colName, t.colInv, t.colDesc, t.colTx].map(c => <th key={c} className="px-3 py-2.5 font-semibold">{c}</th>)}
              {[t.colExcl, t.vat, t.colIncl].map(c => <th key={c} className="px-3 py-2.5 text-right font-semibold">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {slice.map(r => {
              const v = vatOf(r, types)
              const on = sel === r.key
              return (
                <tr key={r.key} onClick={() => editable && setSel(on ? null : r.key)} onDoubleClick={() => editable && setForm({ mode: 'edit', row: r })}
                  className={`border-t border-line ${editable ? 'cursor-pointer' : ''} ${on ? 'bg-brand-soft' : 'hover:bg-paper'}`}>
                  {editable && <td className="px-2 py-2"><input type="radio" aria-label={`Select ${r.invoice_number}`} checked={on} onChange={() => setSel(r.key)} /></td>}
                  <td className="px-3 py-2 num whitespace-nowrap">{r.date}</td><td className="px-3 py-2 num">{r.vat_number}</td>
                  <td className="px-3 py-2">{r.name}</td><td className="px-3 py-2 num">{r.invoice_number}</td>
                  <td className="max-w-[12rem] truncate px-3 py-2 text-muted" title={r.description}>{r.description}</td>
                  <td className="px-3 py-2 text-xs">{types[r.type_id]?.label}</td>
                  <td className="px-3 py-2 text-right num">{money(r.amount_excl)}</td>
                  <td className="px-3 py-2 text-right num">{money(v)}</td>
                  <td className="px-3 py-2 text-right num font-medium">{money(r2(r.amount_excl + v))}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {shown.length === 0 && <p className="py-10 text-center text-sm text-muted">{t.noRecords}</p>}
      </div>
      {/* bottom toolbar + pagination, as on the RSL grid */}
      <div className="flex flex-wrap items-center gap-1 border-t border-line bg-paper px-2 py-1.5">
        {editable && <>
          <button className={toolBtn} onClick={() => setForm({ mode: 'add', row: blank() })} title={t.add}><Plus size={16} className="text-brand" /><span className="hidden sm:inline">{t.add}</span></button>
          <button className={toolBtn} onClick={needRow(r => setForm({ mode: 'edit', row: r }))} title={t.edit}><Pencil size={15} /><span className="hidden sm:inline">{t.edit}</span></button>
          <button className={toolBtn} onClick={needRow(r => { setRows(rs => rs.filter(x => x.key !== r.key)); setSel(null) })} title={t.del}><Trash2 size={15} className="text-audit" /><span className="hidden sm:inline">{t.del}</span></button>
        </>}
        <button className={toolBtn} onClick={() => setShowSearch(s => !s)} aria-pressed={showSearch} title={t.search}><Search size={15} /><span className="hidden sm:inline">{t.search}</span></button>
        <button className={toolBtn} onClick={() => { setQ(''); setSel(null); setPage(1); setHint('') }} title={t.refresh}><RefreshCw size={15} /><span className="hidden sm:inline">{t.refresh}</span></button>
        {hint && <span className="px-2 text-xs text-review">{hint}</span>}
        <div className="ml-auto flex items-center gap-1 text-xs text-muted">
          <button className={toolBtn} disabled={p <= 1} onClick={() => setPage(p - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button>
          <span className="num">{t.pageOf(p, pages)}</span>
          <button className={toolBtn} disabled={p >= pages} onClick={() => setPage(p + 1)} aria-label="Next page"><ChevronRight size={15} /></button>
          <span className="hidden num sm:inline">· {shown.length ? t.view((p - 1) * PAGE + 1, Math.min(p * PAGE, shown.length), shown.length) : t.noRecords}</span>
        </div>
      </div>
      {form && (
        <RecordModal initial={form.row} mode={form.mode} rows={rows} txTypes={txTypes} start={start} end={end} t={t}
          onClose={() => setForm(null)}
          onSave={row => {
            setRows(rs => (form.mode === 'add' ? [...rs, row] : rs.map(x => (x.key === row.key ? row : x))))
            if (form.mode === 'add') setPage(Math.ceil((rows.length + 1) / PAGE))
            setSel(row.key); setForm(null); onSaved()
          }} />
      )}
    </section>
  )
}

function RecordModal({ initial, mode, rows, txTypes, start, end, t, onClose, onSave }: {
  initial: Row; mode: 'add' | 'edit'; rows: Row[]; txTypes: TxType[]; start: string; end: string; t: TT; onClose: () => void; onSave: (r: Row) => void
}) {
  const [f, setF] = useState({ ...initial, amount: initial.amount_excl ? String(initial.amount_excl) : '' })
  const [err, setErr] = useState('')
  const type = txTypes.find(x => x.id === f.type_id)
  const amt = Number(f.amount) || 0
  const vat = type ? r2(amt * type.rate) : 0
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  function submit() {
    if (!f.date || !f.vat_number.trim() || !f.name.trim() || !f.invoice_number.trim() || !f.type_id || !f.amount) return setErr(t.required)
    if (!(amt > 0)) return setErr(t.amountPos)
    if (f.date < start || f.date > end) return setErr(t.dateIn(start, end))
    const dup = rows.some(r => r.key !== f.key && r.invoice_number.trim().toLowerCase() === f.invoice_number.trim().toLowerCase() && r.vat_number.trim().toLowerCase() === f.vat_number.trim().toLowerCase())
    if (dup && !window.confirm(t.dupWarn)) return
    onSave({ key: f.key, date: f.date, vat_number: f.vat_number.trim(), name: f.name.trim(), invoice_number: f.invoice_number.trim(), description: f.description.trim(), type_id: f.type_id, amount_excl: r2(amt) })
  }

  const inp = 'mt-1 w-full rounded-md border border-line bg-white px-2.5 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand'
  const lab = 'block text-xs font-medium text-muted'
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-ink/50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={mode === 'add' ? t.addTitle : t.editTitle} className="my-8 w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between bg-brand px-4 py-3 text-white">
          <h3 className="font-semibold">{mode === 'add' ? t.addTitle : t.editTitle}</h3>
          <button onClick={onClose} aria-label={t.close} className="rounded p-1 hover:bg-white/15"><X size={18} /></button>
        </div>
        <form noValidate className="grid gap-3 p-4 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); submit() }}>
          <label className={lab}>{t.date} *<input type="date" className={inp} min={start} max={end} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
          <label className={lab}>{t.colVat} *<input className={`${inp} num`} maxLength={20} value={f.vat_number} onChange={e => setF({ ...f, vat_number: e.target.value })} /></label>
          <label className={`${lab} sm:col-span-2`}>{t.name} *<input className={inp} maxLength={160} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
          <label className={lab}>{t.colInv} *<input className={`${inp} num`} maxLength={40} value={f.invoice_number} onChange={e => setF({ ...f, invoice_number: e.target.value })} /></label>
          <label className={lab}>{t.excl} *<input className={`${inp} num`} inputMode="decimal" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></label>
          <label className={`${lab} sm:col-span-2`}>{t.tx} *
            <select className={inp} value={f.type_id} onChange={e => setF({ ...f, type_id: e.target.value })}>
              <option value="">{t.choose}</option>
              {txTypes.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </label>
          <label className={`${lab} sm:col-span-2`}>{t.desc}<textarea className={`${inp} min-h-16`} maxLength={300} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-paper px-3 py-2 text-sm sm:col-span-2">
            <span className="text-muted">{t.vat}{type ? ` @ ${Math.round(type.rate * 100)}%` : ''}</span><span className="text-right num">{money(vat)}</span>
            <span className="text-muted">{t.colIncl}</span><span className="text-right num font-semibold">{money(r2(amt + vat))}</span>
          </div>
          {err && <p role="alert" className="rounded-md bg-audit-soft px-3 py-2 text-sm text-audit sm:col-span-2">{err}</p>}
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" className={`${actionBtn} bg-brand text-white hover:bg-brand-dark`}><Save size={14} />{t.save}</button>
            <button type="button" onClick={onClose} className={`${actionBtn} bg-white text-ink ring-1 ring-line hover:bg-paper`}><RotateCcw size={14} />{t.cancel}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ConfirmModal({ kind, period, rows, calc, t, onClose, onFiled }: {
  kind: 'submit' | 'nil'; period: string; rows: Row[]; calc: { output: number; input: number; net: number }; t: TT; onClose: () => void; onFiled: (r: FileResult) => void
}) {
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  async function go() {
    setBusy(true); setErr(null)
    try {
      const body = kind === 'nil' ? { nil: true, schedule: [] }
        : { nil: false, schedule: rows.map(r => ({ date: r.date, vat_number: r.vat_number, name: r.name, invoice_number: r.invoice_number, description: r.description, type_id: r.type_id, amount_excl: r.amount_excl })) }
      onFiled(await api<FileResult>(`/portal/vat/returns/${period}`, { method: 'POST', json: body }))
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }
  return (
    <Modal open onClose={onClose} title={kind === 'nil' ? t.confirmNil : t.confirmTitle}>
      <div className="space-y-4 text-sm">
        {kind === 'nil' ? <p>{t.nilText}</p> : (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg bg-paper p-3">
            <dt className="text-muted">{t.period}</dt><dd className="num">{period}</dd>
            <dt className="text-muted">{t.tabSchedule}</dt><dd>{t.records(rows.length)}</dd>
            <dt className="text-muted">{t.output}</dt><dd className="num">M {money(calc.output)}</dd>
            <dt className="text-muted">{t.input}</dt><dd className="num">M {money(calc.input)}</dd>
            <dt className="font-semibold">{calc.net < 0 ? t.refundable : calc.net > 0 ? t.payable : t.net}</dt><dd className="num font-semibold">M {money(Math.abs(calc.net))}</dd>
          </dl>
        )}
        <label className="flex items-start gap-2.5 rounded-lg border border-line p-3">
          <input type="checkbox" className="mt-0.5" checked={agree} onChange={e => setAgree(e.target.checked)} />
          <span>{t.declare}</span>
        </label>
        <ErrorBox error={err} />
        <div className="flex gap-2">
          <button disabled={!agree || busy} onClick={go} className={`${actionBtn} bg-brand text-white hover:bg-brand-dark`}><Send size={14} />{busy ? t.submitting : kind === 'nil' ? t.nil : t.submit}</button>
          <button onClick={onClose} className={`${actionBtn} bg-white text-ink ring-1 ring-line hover:bg-paper`}>{t.cancel}</button>
        </div>
      </div>
    </Modal>
  )
}
