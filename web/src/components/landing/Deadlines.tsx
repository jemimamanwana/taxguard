import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, ChevronRight, X } from 'lucide-react'
import { useLang, useT, type Lang } from '../../lib/i18n'

// ASSUMPTION (demo): monthly VAT and PAYE returns and payments are due on the 20th of the following month;
// the annual income tax return is due on 30 June (tax year 1 April - 31 March). Confirm with RSL before relying on these.
type Deadline = { date: Date; title: Record<Lang, string>; detail: Record<Lang, string> }

const MONTHS: Record<Lang, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  // Lesotho orthography; draft - native-speaker review needed
  st: ['Pherekhong', 'Hlakola', 'Hlakubele', 'Mmesa', 'Motšeanong', 'Phupjane', 'Phupu', 'Phato', 'Loetse', 'Mphalane', 'Pulungoana', 'Tšitoe'],
}

function upcomingDeadlines(today = new Date(), monthly = 4): Deadline[] {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const out: Deadline[] = []
  for (let k = -1; k < 6 && out.length < monthly; k++) {
    const period = new Date(start.getFullYear(), start.getMonth() + k, 1)
    const due = new Date(period.getFullYear(), period.getMonth() + 1, 20)
    if (due < start) continue
    const en = `${MONTHS.en[period.getMonth()]} ${period.getFullYear()}`
    const st = `${MONTHS.st[period.getMonth()]} ${period.getFullYear()}`
    out.push({ date: due, title: { en: 'VAT and PAYE returns and payments', st: 'Lipoleloana le litefo tsa VAT le PAYE' },
      detail: { en: `For ${en}`, st: `Bakeng sa ${st}` } })
  }
  for (const y of [start.getFullYear(), start.getFullYear() + 1]) {
    const due = new Date(y, 5, 30)
    if (due >= start) {
      out.push({ date: due, title: { en: 'Annual income tax return', st: 'Poleloana ea selemo ea lekhetho la chelete' },
        detail: { en: `Tax year ending 31 March ${y}`, st: `Selemo sa lekhetho se felang 31 Hlakubele ${y}` } })
      break
    }
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime())
}

const T = {
  en: { tab: 'Tax deadlines', title: 'Upcoming tax deadlines', days: (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`),
    note: 'Demo dates based on assumed rules. Confirm with RSL before relying on them.', tool: 'Work out the due date for any period', close: 'Close' },
  st: { tab: 'Matsatsi a ho lefa', title: 'Matsatsi a tlang a ho lefa lekhetho', days: (n: number) => (n === 0 ? 'Kajeno' : n === 1 ? 'Hosane' : `Ka matsatsi a ${n}`),
    note: 'Matsatsi a mohlala a thehiloeng melaong e nahanoang. Netefatsa le RSL.', tool: 'Fumana letsatsi la ho lefa bakeng sa nako efe kapa efe', close: 'Koala' },
}

/** Orange-edge vertical tab (fixed right) that opens a slide-out panel with the next due dates. */
export default function DeadlinesTab({ toolHref }: { toolHref: string }) {
  const t = useT(T)
  const { lang } = useLang()
  const [open, setOpen] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)
  const tabRef = useRef<HTMLButtonElement>(null)
  const items = upcomingDeadlines()
  const today = new Date(); today.setHours(0, 0, 0, 0)

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); tabRef.current?.focus() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open])

  return (
    <>
      <button ref={tabRef} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}
        className="vertical-tab fixed right-0 top-[72%] z-30 -translate-y-1/2 rounded-r-md bg-brand px-1.5 py-3 text-xs font-medium sm:top-1/2 sm:px-2 sm:py-4 sm:text-sm tracking-wide text-white shadow-lg hover:bg-brand-dark">
        {t.tab} ›
      </button>
      <div className={`fixed inset-0 z-40 bg-ink/40 transition-opacity ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={() => setOpen(false)} />
      <aside role="dialog" aria-modal="true" aria-label={t.title} inert={!open}
        className={`fixed right-0 top-0 z-50 flex h-full w-full max-w-sm flex-col bg-white transition-transform duration-300 ${open ? 'translate-x-0 shadow-2xl' : 'translate-x-full'}`}>
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="flex items-center gap-2 text-lg font-medium"><CalendarClock size={20} strokeWidth={1.5} className="text-brand" aria-hidden />{t.title}</h2>
          <button ref={closeRef} onClick={() => { setOpen(false); tabRef.current?.focus() }} aria-label={t.close} className="rounded p-1.5 hover:bg-paper"><X size={20} /></button>
        </div>
        <ol className="flex-1 overflow-y-auto">
          {items.map((d, i) => {
            const days = Math.round((d.date.getTime() - today.getTime()) / 86_400_000)
            return (
              <li key={i} className="flex gap-4 border-b border-line px-5 py-4">
                <div className="w-12 shrink-0 text-center">
                  <div className="text-2xl font-medium leading-none text-brand num">{d.date.getDate()}</div>
                  <div className="mt-1 text-[11px] uppercase tracking-wide text-muted">{MONTHS[lang][d.date.getMonth()].slice(0, 3)}</div>
                </div>
                <div className="min-w-0">
                  <div className="font-medium">{d.title[lang]}</div>
                  <div className="text-sm text-muted">{d.detail[lang]}</div>
                  <div className={`mt-0.5 text-xs font-medium ${days <= 7 ? 'text-review' : 'text-muted'}`}>{t.days(days)}</div>
                </div>
              </li>
            )
          })}
        </ol>
        <div className="space-y-3 border-t border-line px-5 py-4">
          <Link to={toolHref} className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">{t.tool}<ChevronRight size={15} aria-hidden /></Link>
          <p className="text-xs text-muted">{t.note}</p>
        </div>
      </aside>
    </>
  )
}
