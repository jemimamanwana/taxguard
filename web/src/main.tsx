import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { LangProvider } from './lib/i18n'
import { registerSW } from 'virtual:pwa-register'

// Offline support: cache the app so it opens without a connection, and update it quietly when a new version is deployed
if ('serviceWorker' in navigator) registerSW({ immediate: true })

createRoot(document.getElementById('root')!).render(<StrictMode><LangProvider><App /></LangProvider></StrictMode>)
