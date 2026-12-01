// Día, noche o automático (según el sistema). Se guarda en este equipo y se aplica con <html data-theme="…">; los
// colores de cada modo están en src/styles.css y brands/<id>/theme.css. index.html lo aplica antes de pintar.
import { useSyncExternalStore } from 'react'

export type Theme = 'auto' | 'light' | 'dark'

const KEY = 'sula.theme'
const listeners = new Set<() => void>()

function read(): Theme {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : 'auto'
  } catch {
    return 'auto'
  }
}

let current = read()

/** El color de la barra del navegador y de la app instalada sigue al modo elegido. */
function syncThemeColor() {
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
  metas.forEach((meta) => {
    if (!meta.dataset.media) meta.dataset.media = meta.getAttribute('media') ?? ''
    if (!meta.dataset.content) meta.dataset.content = meta.content
    if (current === 'auto') {
      meta.setAttribute('media', meta.dataset.media)
      meta.content = meta.dataset.content
    } else {
      meta.removeAttribute('media')
      if (bg) meta.content = bg
    }
  })
}

export function applyTheme(theme: Theme) {
  if (theme === 'auto') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
  syncThemeColor()
}

export function setTheme(theme: Theme) {
  current = theme
  try {
    if (theme === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, theme)
  } catch {
    // sin almacenamiento: dura lo que la pestaña
  }
  applyTheme(theme)
  listeners.forEach((listener) => listener())
}

export const useTheme = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )

// Al abrir: index.html ya puso data-theme; aquí se ajusta el color de la barra cuando ya cargaron los estilos.
if (typeof window !== 'undefined') window.requestAnimationFrame(() => applyTheme(current))
