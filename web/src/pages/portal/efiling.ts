// Shared types and helpers for the RSL-style VAT e-filing screens.

export type TxType = { id: string; label: string; direction: 'output' | 'input'; rate: number; line: string; imported?: 'goods' | 'services' }
export type ReturnLine = { section: string; code: string; name: string; total?: string; calc?: string }
export type Meta = { transaction_types: TxType[]; return_lines: ReturnLine[] }

export type Row = {
  key: string; date: string; vat_number: string; name: string; invoice_number: string; description: string
  type_id: string; amount_excl: number
}
export type Header = {
  tin: string; legal_name: string; physical_address: string; postal_address: string; vat_number: string; district: string
  tax_type: string; period: string; period_label: string; due_date: string; version: number
}

export const r2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100

/** Money as on the RSL return: 2 decimals, thousands separators, negatives in brackets. */
export function money(x: number | null | undefined) {
  if (x == null || isNaN(x)) return '—'
  const s = Math.abs(x).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return x < 0 ? `(${s})` : s
}

export const vatOf = (row: Row, types: Record<string, TxType>) => r2(row.amount_excl * (types[row.type_id]?.rate ?? 0))

/** Same line computation as the server (the server result is what gets filed). */
export function computeLines(rows: Row[], types: Record<string, TxType>) {
  const acc: Record<string, { amount: number; vat: number }> = {}
  const add = (k: string, a: number, v: number) => { acc[k] = { amount: (acc[k]?.amount ?? 0) + a, vat: (acc[k]?.vat ?? 0) + v } }
  let outA = 0, outV = 0, inA = 0, inV = 0
  for (const r of rows) {
    const t = types[r.type_id]
    if (!t) continue
    const v = vatOf(r, types)
    add(t.line, r.amount_excl, v)
    if (t.direction === 'output') { outA += r.amount_excl; outV += v } else { inA += r.amount_excl; inV += v }
  }
  acc['5'] = { amount: outA, vat: outV }
  acc['9'] = { amount: inA, vat: inV }
  acc['10'] = { amount: 0, vat: inV }
  acc['11'] = { amount: 0, vat: outV - inV }
  for (const k of Object.keys(acc)) acc[k] = { amount: r2(acc[k].amount), vat: r2(acc[k].vat) }
  return { lines: acc, output: r2(outV), input: r2(inV), net: r2(outV - inV) }
}

// ---------------------------------------------------------------- CSV (DOWNLOAD / UPLOAD)
export const CSV_HEADER = ['Date', 'VAT Number', 'Name of Supplier/Customer', 'Invoice Number', 'Description', 'Transaction', 'Amount Exclusive', 'VAT', 'Amount Inclusive']

const esc = (v: string | number) => {
  const s = String(v)
  // neutralise spreadsheet formula injection, then quote
  const safe = /^[=+\-@]/.test(s) && isNaN(Number(s)) ? `'${s}` : s
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(rows: Row[], types: Record<string, TxType>) {
  const lines = rows.map(r => {
    const v = vatOf(r, types)
    return [r.date, r.vat_number, r.name, r.invoice_number, r.description, types[r.type_id]?.label ?? r.type_id, r.amount_excl.toFixed(2), v.toFixed(2), r2(r.amount_excl + v).toFixed(2)].map(esc).join(',')
  })
  return [CSV_HEADER.join(','), ...lines].join('\r\n')
}

function parseCsvText(text: string): string[][] {
  const out: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (ch === '"') q = false; else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some(c => c.trim() !== '')) out.push(row)
      row = []
    } else cell += ch
  }
  row.push(cell)
  if (row.some(c => c.trim() !== '')) out.push(row)
  return out
}

/** Parse an uploaded schedule. Returns valid rows plus a readable error per rejected line. */
export function fromCsv(text: string, types: TxType[], start: string, end: string): { rows: Row[]; errors: string[] } {
  const byLabel = new Map(types.map(t => [t.label.toLowerCase(), t.id]))
  const table = parseCsvText(text.replace(/^\uFEFF/, ''))
  const rows: Row[] = [], errors: string[] = []
  const body = table.length && table[0][0]?.toLowerCase().includes('date') ? table.slice(1) : table
  body.forEach((c, i) => {
    const n = i + 2
    const [date, vat, name, inv, desc, tx, amt] = c.map(s => (s ?? '').trim().replace(/^'/, ''))
    const type_id = byLabel.get((tx ?? '').toLowerCase())
    const amount = Number(String(amt ?? '').replace(/[\s,]/g, ''))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return errors.push(`Line ${n}: date must be YYYY-MM-DD`)
    if (date < start || date > end) return errors.push(`Line ${n}: ${date} is outside the return period`)
    if (!vat || !name || !inv) return errors.push(`Line ${n}: VAT number, name and invoice number are required`)
    if (!type_id) return errors.push(`Line ${n}: unknown transaction "${tx}"`)
    if (!(amount > 0)) return errors.push(`Line ${n}: amount must be more than 0`)
    rows.push({ key: crypto.randomUUID(), date, vat_number: vat, name, invoice_number: inv, description: desc ?? '', type_id, amount_excl: r2(amount) })
  })
  return { rows, errors }
}

export function download(name: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + text], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---------------------------------------------------------------- drafts (kept in this browser until filed)
const draftKey = (tin: string, period: string) => `taxguard.vatdraft.${tin}.${period}`
export function loadDraft(tin: string, period: string): Row[] | null {
  try { const s = localStorage.getItem(draftKey(tin, period)); return s ? JSON.parse(s) : null } catch { return null }
}
export function saveDraft(tin: string, period: string, rows: Row[]) {
  try { localStorage.setItem(draftKey(tin, period), JSON.stringify(rows)) } catch { /* storage blocked */ }
}
export function clearDraft(tin: string, period: string) {
  try { localStorage.removeItem(draftKey(tin, period)) } catch { /* storage blocked */ }
}
