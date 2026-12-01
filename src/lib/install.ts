// Instalar la web como app (PWA). Chrome y Edge avisan con «beforeinstallprompt» y se instala con un botón; en iPhone,
// iPad y Safari de Mac no hay botón: se explica cómo agregarla desde el menú Compartir.
import { useSyncExternalStore } from 'react'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event as InstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    notify()
  })
}

/** Ya corre como app instalada (ventana propia, sin barra del navegador). */
export const isInstalled = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)

/** Safari (iPhone, iPad o Mac): se instala desde Compartir. */
export const isSafari = () => typeof navigator !== 'undefined' && /Safari\//.test(navigator.userAgent) && !/Chrome|CriOS|Edg|Android/.test(navigator.userAgent)

export function useInstall() {
  const prompt = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => deferred,
  )
  return {
    canPrompt: Boolean(prompt),
    async install() {
      if (!deferred) return
      await deferred.prompt()
      await deferred.userChoice.catch(() => null)
      deferred = null
      notify()
    },
  }
}
