export const M = (x: number | null | undefined, digits = 0) =>
  x == null || isNaN(x) ? '—' : `M ${Number(x).toLocaleString('en-ZA', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`

export const Mshort = (x: number | null | undefined) => {
  if (x == null) return '—'
  const a = Math.abs(x)
  if (a >= 1e9) return `M ${(x / 1e9).toFixed(1)}bn`
  if (a >= 1e6) return `M ${(x / 1e6).toFixed(1)}m`
  if (a >= 1e3) return `M ${(x / 1e3).toFixed(0)}k`
  return `M ${x.toFixed(0)}`
}

export const pct = (x: number | null | undefined, d = 0) => (x == null ? '—' : `${(x * 100).toFixed(d)}%`)

export const LANE_LABEL: Record<string, string> = { fast_track: 'Fast-track', review: 'Officer review', audit: 'Audit' }

export const ROLE_LABEL: Record<string, string> = {
  refund_auditor: 'Refund auditor', risk_analyst: 'Risk analyst', special_sectors: 'Special Sectors auditor',
  admin: 'Administrator', taxpayer: 'Taxpayer',
}

export const RULE_SHORT: Record<string, string> = {
  R01: 'Claims a refund most months', R02: 'Input VAT without invoices', R03: 'Supplier did not declare the sale',
  R04: 'Duplicate invoice', R05: 'Reverse-charge VAT missing', R06: 'Input VAT high for the sector', R07: 'Unusual refund spike',
  R08: 'High-risk suppliers', R09: 'Fees to low-tax group entities', R10: 'Losses year after year', R11: 'Margin far below peers',
  R12: 'Group loan interest with losses', ANOM: 'Statistically unusual',
  D01: 'Financial statements missing', D02: 'Returns not filed', D03: 'Records disagree',
  M01: 'Export sales', M02: 'Capital purchases', M03: 'Clean history', M04: 'Seasonal pattern',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "2026-09" -> "Sep 2026" */
export const period = (p?: string | null) => {
  if (!p || !/^\d{4}-\d{2}$/.test(p)) return p ?? ''
  return `${MONTHS[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`
}
