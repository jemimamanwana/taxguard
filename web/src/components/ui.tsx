import { useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { apiBlobUrl } from '../lib/api'
import { LANE_LABEL } from '../lib/format'

/* ------------------------------------------------------------------ layout */
export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold text-ink">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted max-w-2xl">{sub}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  )
}

/** Flat white panel. Title sits inside the padding; no divider unless the content needs one. */
export function Card({ title, actions, children, className = '', pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`bg-white rounded-xl border border-line ${className}`}>
      {title && (
        <header className={`flex items-center justify-between gap-3 ${pad ? 'px-5 pt-5' : 'px-5 py-4 border-b border-line'}`}>
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {actions}
        </header>
      )}
      <div className={pad ? (title ? 'px-5 pb-5 pt-3' : 'p-5') : ''}>{children}</div>
    </section>
  )
}

/* ------------------------------------------------------------------ verdict */
export const LANE_COLOR: Record<string, string> = { fast_track: 'var(--color-fast)', review: 'var(--color-review)', audit: 'var(--color-audit)' }
const laneText: Record<string, string> = { fast_track: 'text-fast', review: 'text-review', audit: 'text-audit' }
const laneDot: Record<string, string> = { fast_track: 'bg-fast', review: 'bg-review', audit: 'bg-audit' }

export function LanePill({ lane, large = false }: { lane?: string | null; large?: boolean }) {
  if (!lane) return <span className="text-faint">—</span>
  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${laneText[lane]} ${large ? 'text-base' : 'text-[13px]'}`}>
      <span className={`rounded-full ${laneDot[lane]} ${large ? 'w-2.5 h-2.5' : 'w-2 h-2'}`} />
      {LANE_LABEL[lane]}
    </span>
  )
}

/** The memorable element: where this claim's score sits against the lane thresholds. */
export function VerdictTrack({ score, lane, review = 15, audit = 35 }: { score: number; lane: string; review?: number; audit?: number }) {
  const pos = Math.max(0, Math.min(100, score))
  return (
    <div className="w-full">
      <div className="relative h-2 rounded-full overflow-hidden flex" aria-hidden>
        <div className="bg-fast/20" style={{ width: `${review}%` }} />
        <div className="bg-review/20" style={{ width: `${audit - review}%` }} />
        <div className="bg-audit/20 flex-1" />
        <div className="absolute inset-y-0 left-0 rounded-full settle" style={{ width: `${Math.max(pos, 1.5)}%`, background: LANE_COLOR[lane] }} />
      </div>
      <div className="relative h-5 mt-1 text-[11px] text-faint num">
        <span className="absolute left-0">0</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${review}%` }}>{review}</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${audit}%` }}>{audit}</span>
        <span className="absolute right-0">100</span>
      </div>
    </div>
  )
}

export function ScoreBar({ score, width = 'w-16' }: { score?: number | null; width?: string }) {
  const s = score ?? 0
  const col = s >= 35 ? 'bg-audit' : s >= 15 ? 'bg-review' : 'bg-fast'
  return (
    <div className="flex items-center gap-2">
      <div className={`${width} h-1 rounded-full bg-line overflow-hidden`}>
        <div className={`h-full ${col}`} style={{ width: `${Math.max(Math.min(100, s), 2)}%` }} />
      </div>
      <span className="num text-xs text-muted w-6 text-right">{s.toFixed(0)}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ small parts */
export function Chip({ children, tone = 'neutral', title }: { children: ReactNode; tone?: 'neutral' | 'risk' | 'good' | 'warn' | 'brand'; title?: string }) {
  const cls = {
    neutral: 'bg-paper text-muted', risk: 'bg-audit-soft text-audit', good: 'bg-fast-soft text-fast',
    warn: 'bg-review-soft text-review', brand: 'bg-brand-soft text-brand',
  }[tone]
  return <span title={title} className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>
}

/** Rule code shown as quiet text, not a badge. */
export function Code({ children, tone = 'ink' }: { children: ReactNode; tone?: 'ink' | 'good' | 'muted' }) {
  const c = tone === 'good' ? 'text-fast' : tone === 'muted' ? 'text-faint' : 'text-muted'
  return <span className={`num text-xs font-semibold ${c} w-10 shrink-0`}>{children}</span>
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'fast' | 'review' | 'audit' | 'brand' }) {
  const c = tone ? { fast: 'text-fast', review: 'text-review', audit: 'text-audit', brand: 'text-brand' }[tone] : 'text-ink'
  return (
    <div className="bg-white rounded-xl border border-line px-5 py-4">
      <div className="text-sm text-muted">{label}</div>
      <div className={`text-2xl font-semibold num mt-1 ${c}`}>{value}</div>
      {sub && <div className="text-xs text-faint mt-1">{sub}</div>}
    </div>
  )
}

export function AuthImage({ path, alt, className }: { path: string; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let u: string | null = null
    setUrl(null); setErr(false)
    apiBlobUrl(path).then(x => { u = x; setUrl(x) }).catch(() => setErr(true))
    return () => { if (u) URL.revokeObjectURL(u) }
  }, [path])
  if (err) return <div className="text-sm text-muted p-6 text-center">Image unavailable</div>
  if (!url) return <div className="animate-pulse bg-paper rounded-lg h-64" />
  return <img src={url} alt={alt} className={className} />
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 bg-ink/40 flex items-start justify-center p-4 overflow-auto" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`bg-white rounded-2xl shadow-2xl shadow-ink/10 w-full ${wide ? 'max-w-5xl' : 'max-w-xl'} my-10`} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 pt-5">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-muted hover:bg-paper"><X size={18} /></button>
        </div>
        <div className="p-6 pt-4">{children}</div>
      </div>
    </div>
  )
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted py-10 justify-center">
      <span className="w-4 h-4 rounded-full border-2 border-brand border-t-transparent animate-spin" />{label}
    </div>
  )
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null
  return <div role="alert" className="rounded-lg bg-audit-soft text-audit text-sm px-3 py-2">{String((error as Error).message || error)}</div>
}

export function Btn({ children, onClick, tone = 'primary', disabled, type = 'button', className = '', title }: {
  children: ReactNode; onClick?: () => void; tone?: 'primary' | 'ghost' | 'quiet' | 'fast' | 'review' | 'audit'; disabled?: boolean; type?: 'button' | 'submit'; className?: string; title?: string
}) {
  const cls = {
    primary: 'bg-brand text-white hover:bg-brand-dark', ghost: 'bg-white text-ink border border-line-strong hover:bg-paper',
    quiet: 'text-brand hover:bg-brand-soft',
    fast: 'bg-fast text-white hover:brightness-95', review: 'bg-review text-white hover:brightness-95', audit: 'bg-audit text-white hover:brightness-95',
  }[tone]
  return (
    <button type={type} title={title} disabled={disabled} onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${cls} ${className}`}>
      {children}
    </button>
  )
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(true)
  const [n, setN] = useState(0)
  useEffect(() => {
    let alive = true
    setLoading(true); setError(null)
    fn().then(d => alive && setData(d)).catch(e => alive && setError(e)).finally(() => alive && setLoading(false))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n])
  return { data, error, loading, reload: () => setN(x => x + 1), setData }
}
