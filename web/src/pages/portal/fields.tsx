import type { ReactNode } from 'react'

export const inputCls = 'mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand'

export function Field({ label, children, hint, className = '' }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block text-xs font-medium text-muted ${className}`}>
      {label}
      {children}
      {hint && <span className="mt-0.5 block font-normal text-[11px]">{hint}</span>}
    </label>
  )
}

export function Success({ children }: { children: ReactNode }) {
  return <div role="status" className="rounded-lg bg-fast-soft text-fast text-sm px-3 py-2">{children}</div>
}

export function PageTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div>
      <h1 className="text-xl font-semibold">{title}</h1>
      {sub && <p className="text-sm text-muted mt-1">{sub}</p>}
    </div>
  )
}
