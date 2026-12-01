// Recorrido guiado de la demo: un panel abajo con «Paso 1 de 11» que lleva a cada pantalla y marca lo que hay que
// ver. Se empieza desde la página de inicio, la de entrar, la guía (/guia) o la franja de la demo en el panel.
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { OPERATOR } from '../brand'
import { api } from '../lib/api'
import { isDemoUser } from '../lib/demo'
import { endTour, goToStep, startTour, useTour, type TourContext } from '../lib/tour'
import type { User } from '../lib/types'

interface Step {
  path: (ctx: TourContext) => string
  /** Lo que se marca en la pantalla (si no aparece, solo se muestra el texto). */
  target?: string
  title: string
  text: string
}

export const TOUR_STEPS: Step[] = [
  {
    path: () => '/bo',
    target: '[data-tour="bo-kpis"]',
    title: `El back office de ${OPERATOR}`,
    text: `Aquí ${OPERATOR} ve toda su red: comercios, clientes, visitas y ventas, con gráficas por día. Cambia entre 7, 30 y 90 días arriba.`,
  },
  {
    path: () => '/bo/comercios',
    title: 'Los comercios de la red',
    text: 'La lista de comercios con sus números. Toca uno para ver su detalle: programas, promociones y últimos movimientos.',
  },
  {
    path: () => '/panel',
    target: '[data-tour="programas"]',
    title: 'El panel del comercio',
    text: 'Así lo ve el dueño de Café La Ceiba. Estos son sus programas de lealtad; con «Nuevo programa» crea otro en dos minutos.',
  },
  {
    path: () => '/panel/tablero',
    target: '[data-tour="tablero"]',
    title: 'Su tablero',
    text: 'Visitas, ventas, ticket promedio y cuántos clientes regresan, comparado con el periodo anterior.',
  },
  {
    path: (c) => (c.programId ? `/panel/programas/${c.programId}` : '/panel'),
    target: '[data-tour="diseno"]',
    title: 'La tarjeta con su marca',
    text: 'En cada programa el comercio diseña su tarjeta: color, íconos de los sellos, fondo y textos. La vista previa cambia al momento.',
  },
  {
    path: () => '/panel',
    target: '[data-tour="juegos"]',
    title: 'Ruleta y rifas',
    text: 'Cada visita le da al cliente una vuelta de ruleta o un boleto de rifa. Aquí el comercio crea los juegos, elige los premios y sortea la rifa.',
  },
  {
    path: () => '/panel',
    target: '[data-tour="cartel"]',
    title: 'El cartel con el QR',
    text: 'El comercio lo imprime y lo pone en el mostrador. El cliente lo escanea con su cámara para unirse.',
  },
  {
    path: (c) => `/unete/${c.joinSlug}`,
    target: '[data-tour="unirse"]',
    title: 'El cliente se une',
    text: 'Al escanear el cartel llega aquí: pone su nombre y su celular y ya tiene su tarjeta. No descarga nada.',
  },
  {
    path: (c) => `/tarjeta/${c.cardId}`,
    target: '.wcard',
    title: 'La tarjeta del cliente',
    text: 'La guarda en el Wallet de su teléfono con un toque. Se actualiza sola cada vez que suma un sello o puntos.',
  },
  {
    path: (c) => `/tarjeta/${c.cardId}`,
    target: '[data-tour="juegos-cliente"]',
    title: 'Juega y gana',
    text: 'Con cada visita gira la ruleta. Si gana, le sale un cupón que muestra en caja. Pruébalo: toca «Girar».',
  },
  {
    path: (c) => `/panel/tarjetas/${c.cardId}`,
    target: '[data-tour="caja"]',
    title: 'En caja',
    text: 'El cajero escanea el QR de la tarjeta y llega aquí: le da el sello o los puntos y canjea los premios de la ruleta. ¡Ya viste todo!',
  },
]

/** El botón que entra a la demo (si hace falta) y empieza el recorrido. */
export function TourButton({
  className = 'btn btn-primary',
  label = 'Ver el recorrido guiado',
  onSession,
}: {
  className?: string
  label?: string
  /** La página de entrar redirige sola al tener sesión: le avisa a dónde ir. */
  onSession?: (to: '/bo', token: string, user: User) => void
}) {
  const { user, signIn } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function start() {
    setBusy(true)
    setError(null)
    try {
      if (!isDemoUser(user)) {
        const res = await api<{ token: string; user: User }>('/demo/session', { method: 'POST' })
        if (onSession) onSession('/bo', res.token, res.user)
        else signIn(res.token, res.user)
      }
      await startTour()
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={start}>
        {busy ? 'Preparando…' : label}
      </button>
      {error && <p className="notice notice-error" style={{ margin: 0 }}>{error}</p>}
    </>
  )
}

/** El panel del recorrido (va en App, sobre cualquier página). */
export function TourPanel() {
  const tour = useTour()
  const navigate = useNavigate()
  const location = useLocation()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const step = tour ? TOUR_STEPS[Math.min(tour.step, TOUR_STEPS.length - 1)] : null
  const path = tour && step ? step.path(tour.ctx) : null

  // Lleva a la pantalla del paso cuando cambia el paso (si la persona se va a otra pantalla, se le deja explorar).
  const here = useRef(location.pathname)
  here.current = location.pathname
  useEffect(() => {
    if (path && here.current !== path) navigate(path)
  }, [path, navigate])

  // Marca lo que hay que ver cuando la página termine de cargar (lo busca unos segundos).
  useEffect(() => {
    if (!step?.target || !path || location.pathname !== path) return
    let marked: Element | null = null
    let tries = 0
    const later: number[] = []
    const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    // Arriba de la pantalla (el panel del recorrido va abajo). Se acomoda otra vez cuando termina de cargar lo de
    // arriba (una lista larga lo empuja hacia abajo).
    const show = () => marked?.scrollIntoView({ behavior, block: 'start' })
    const timer = window.setInterval(() => {
      const el = document.querySelector(step.target!)
      if (el || ++tries > 30) window.clearInterval(timer)
      if (!el) return
      marked = el
      el.classList.add('tour-target')
      show()
      later.push(window.setTimeout(show, 900), window.setTimeout(show, 2000))
    }, 200)
    return () => {
      window.clearInterval(timer)
      later.forEach((t) => window.clearTimeout(t))
      marked?.classList.remove('tour-target')
    }
  }, [step, path, location.pathname])

  // Espacio abajo para que el panel no tape el final de la página, y Escape para salir.
  useEffect(() => {
    if (!tour) return
    document.body.classList.add('tour-on')
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && endTour()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.classList.remove('tour-on')
      window.removeEventListener('keydown', onKey)
    }
  }, [tour])

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true })
  }, [tour?.step])

  if (!tour || !step) return null
  const last = tour.step >= TOUR_STEPS.length - 1
  return (
    <aside className="tour no-print" aria-label="Recorrido guiado">
      <div className="row spread" style={{ gap: 8 }}>
        <span className="small muted">
          Paso {tour.step + 1} de {TOUR_STEPS.length}
        </span>
        <button type="button" className="link-btn" onClick={endTour}>
          Salir del recorrido
        </button>
      </div>
      <div className="tour-progress" aria-hidden="true">
        <span style={{ transform: `scaleX(${(tour.step + 1) / TOUR_STEPS.length})` }} />
      </div>
      <h2 ref={titleRef} tabIndex={-1} aria-live="polite">
        {step.title}
      </h2>
      <p>{step.text}</p>
      <div className="row spread" style={{ gap: 8 }}>
        <button type="button" className="btn btn-ghost" disabled={tour.step === 0} onClick={() => goToStep(tour.step - 1)}>
          Anterior
        </button>
        <button type="button" className="btn btn-primary" onClick={() => (last ? endTour() : goToStep(tour.step + 1))}>
          {last ? 'Terminar' : 'Siguiente'}
        </button>
      </div>
    </aside>
  )
}
