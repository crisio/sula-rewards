import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-700.css'
import { AuthProvider } from './auth'
import App from './App'
import './styles.css'
// El tema de la marca va después: sus colores reemplazan los de styles.css.
import '@brand/theme.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)

// La web como app instalable (PWA): el service worker (public/sw.js) guarda los archivos para abrir rápido y sin señal.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}

// Si alguien deja la página abierta (Safari la guarda así días), al volver a ella se revisa si hay una versión nueva
// publicada y se recarga: así nadie se queda usando una versión vieja.
if (import.meta.env.PROD) {
  const current = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src
  let lastCheck = Date.now()
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !current || Date.now() - lastCheck < 60_000) return
    lastCheck = Date.now()
    try {
      const html = await (await fetch(import.meta.env.BASE_URL, { cache: 'no-store' })).text()
      const latest = html.match(/src="([^"]*\/assets\/index-[^"]+\.js)"/)?.[1]
      if (latest && new URL(latest, location.href).href !== current) location.reload()
    } catch {
      // Sin señal: se sigue con la que hay.
    }
  })
}
