// El recorrido guiado de la demo (src/components/Tour.tsx): en qué paso va y los datos de la demo que usa para armar
// las rutas. Vive en sessionStorage: sigue al recargar la página y se acaba al cerrar la pestaña.
import { useSyncExternalStore } from 'react'
import { api } from './api'
import type { Business, DemoInfo, Program } from './types'

export interface TourContext {
  joinSlug: string
  cardId: string
  /** El programa de sellos del negocio de la demo (para enseñar el diseño de la tarjeta). */
  programId: string | null
}

export interface TourState {
  step: number
  ctx: TourContext
}

const KEY = 'sula.tour'
const BUSINESS_KEY = 'sula.business'

function read(): TourState | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as TourState) : null
  } catch {
    return null
  }
}

let state = read()
const listeners = new Set<() => void>()

function write(next: TourState | null) {
  state = next
  try {
    if (next) sessionStorage.setItem(KEY, JSON.stringify(next))
    else sessionStorage.removeItem(KEY)
  } catch {
    // sin almacenamiento: el recorrido dura lo que dure la página
  }
  listeners.forEach((listener) => listener())
}

export const useTour = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )

export const goToStep = (step: number) => state && write({ ...state, step })
export const endTour = () => write(null)

/**
 * Empieza el recorrido (ya con la sesión de la demo): busca el negocio y la tarjeta de ejemplo y deja ese negocio
 * abierto en el panel.
 */
export async function startTour() {
  const info = await api<DemoInfo>('/demo/info')
  const businesses = await api<Business[]>('/businesses')
  const business = businesses.find((b) => b.slug === info.join_slug) ?? businesses[0]
  let programId: string | null = null
  if (business) {
    try {
      localStorage.setItem(BUSINESS_KEY, business.id)
    } catch {
      // sin almacenamiento: el panel abre el primero
    }
    const programs = await api<Program[]>(`/businesses/${business.id}/programs`)
    programId = (programs.find((p) => p.type === 'sellos') ?? programs[0])?.id ?? null
  }
  write({ step: 0, ctx: { joinSlug: info.join_slug, cardId: info.card_id, programId } })
}
