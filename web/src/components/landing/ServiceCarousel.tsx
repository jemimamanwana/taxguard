import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useT } from '../../lib/i18n'

const T = {
  en: { label: 'Taxpayer services', prev: 'Previous services', next: 'Next services', goTo: (n: number) => `Go to service ${n}` },
  st: { label: 'Litšebeletso tsa balefi', prev: 'Litšebeletso tse fetileng', next: 'Litšebeletso tse latelang', goTo: (n: number) => `Eya tšebeletsong ea ${n}` },
}

const smooth = (): ScrollBehavior => (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

/**
 * Horizontal slider for the service cards: swipe / trackpad scroll with snap points, arrow buttons and position dots.
 * One card (with the next peeking in) on phones, 2 on tablets, 3 on laptops, 4 on wide screens.
 */
export default function ServiceCarousel({ items, className = '' }: { items: { key: string; node: ReactNode }[]; className?: string }) {
  const t = useT(T)
  const track = useRef<HTMLUListElement>(null)
  const [first, setFirst] = useState(0)
  const [visible, setVisible] = useState(1)
  const [atStart, setAtStart] = useState(true)
  const [atEnd, setAtEnd] = useState(false)

  useEffect(() => {
    const el = track.current
    if (!el) return
    const update = () => {
      const cards = [...el.children] as HTMLElement[]
      if (!cards.length) return
      const step = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : cards[0].offsetWidth
      setFirst(Math.min(cards.length - 1, Math.round(el.scrollLeft / step)))
      setVisible(Math.max(1, Math.round((el.clientWidth + 16) / step)))
      setAtStart(el.scrollLeft < 4)
      setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4)
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => { el.removeEventListener('scroll', update); window.removeEventListener('resize', update) }
  }, [items.length])

  const goTo = (i: number) => {
    const el = track.current
    const card = el?.children[Math.max(0, Math.min(items.length - 1, i))] as HTMLElement | undefined
    if (el && card) el.scrollTo({ left: card.offsetLeft - (el.children[0] as HTMLElement).offsetLeft, behavior: smooth() })
  }
  const page = (dir: 1 | -1) => goTo(first + dir * visible)

  return (
    <div role="region" aria-roledescription="carousel" aria-label={t.label} className={className}>
      <ul ref={track}
        onKeyDown={e => { if (e.key === 'ArrowRight') { e.preventDefault(); page(1) } if (e.key === 'ArrowLeft') { e.preventDefault(); page(-1) } }}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-4 px-4 pb-6 pt-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0">
        {items.map((it, i) => (
          <li key={it.key} aria-roledescription="slide" aria-label={`${i + 1} / ${items.length}`}
            className="flex w-[84%] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2rem)/3)] xl:w-[calc((100%-3rem)/4)]">
            {it.node}
          </li>
        ))}
      </ul>
      <div className="mt-1 flex items-center justify-between gap-4 pr-9 sm:pr-10 lg:justify-end lg:gap-6 lg:pr-0">
        <div className="flex items-center gap-1.5" role="group" aria-label={t.label}>
          {items.map((it, i) => {
            const on = i >= first && i < first + visible
            return (
              <button key={it.key} onClick={() => goTo(i)} aria-label={t.goTo(i + 1)} aria-current={i === first ? 'true' : undefined}
                className="grid h-6 place-items-center px-0.5">
                <span className={`block h-1.5 rounded-full transition-all ${on ? 'w-6 bg-brand' : 'w-1.5 bg-line hover:bg-muted'}`} />
              </button>
            )
          })}
        </div>
        <div className="flex gap-2">
          <button onClick={() => page(-1)} disabled={atStart} aria-label={t.prev}
            className="grid h-11 w-11 place-items-center rounded-full border border-line bg-white text-brand transition hover:border-brand disabled:cursor-default disabled:opacity-35 disabled:hover:border-line">
            <ChevronLeft size={20} />
          </button>
          <button onClick={() => page(1)} disabled={atEnd} aria-label={t.next}
            className="grid h-11 w-11 place-items-center rounded-full bg-brand text-white transition hover:bg-brand-dark disabled:cursor-default disabled:opacity-35">
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
    </div>
  )
}
