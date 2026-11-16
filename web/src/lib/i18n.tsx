import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

// Sesotho strings are draft translations - have a native speaker review them before any pilot.
export type Lang = 'en' | 'st'

const KEY = 'taxguard.lang'

function initial(): Lang {
  try {
    const q = new URLSearchParams(window.location.search).get('lang')
    if (q === 'st' || q === 'en') return q
    const s = localStorage.getItem(KEY)
    if (s === 'st' || s === 'en') return s
  } catch { /* storage blocked */ }
  return 'en'
}

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'en', setLang: () => {} })

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initial)
  useEffect(() => {
    document.documentElement.lang = lang
    try { localStorage.setItem(KEY, lang) } catch { /* ignore */ }
  }, [lang])
  return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>
}

export const useLang = () => useContext(Ctx)

/** Pick the right string table for the current language. */
export function useT<T>(table: Record<Lang, T>): T {
  return table[useLang().lang]
}

export function LangToggle({ dark = false }: { dark?: boolean }) {
  const { lang, setLang } = useLang()
  const base = dark ? 'ring-white/30' : 'ring-line bg-white'
  return (
    <div role="group" aria-label="Language / Puo" className={`inline-flex rounded-full ring-1 p-0.5 text-sm ${base}`}>
      {(['en', 'st'] as Lang[]).map(l => {
        const on = lang === l
        const cls = on
          ? (dark ? 'bg-white text-brand' : 'bg-brand text-white')
          : (dark ? 'text-white/80 hover:text-white' : 'text-muted hover:text-ink')
        return (
          <button key={l} type="button" lang={l} aria-pressed={on} onClick={() => setLang(l)}
            className={`rounded-full px-3 py-1 font-medium transition-colors ${cls}`}>
            {l === 'en' ? 'English' : 'Sesotho'}
          </button>
        )
      })}
    </div>
  )
}
