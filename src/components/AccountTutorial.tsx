// El tutorial de la app del cliente (/cuenta): unas pantallas que se deslizan la primera vez que alguien la abre en ese
// teléfono o tablet, para que sepa para qué sirve y cómo se usa. Se adapta a la marca (recarga de prueba o en caja,
// saldo de la red o de cada negocio, transferencias) y usa los datos de la persona cuando ya cargaron.
// Se vuelve a ver desde «La app» → «Ver cómo funciona» (openAccountTutorial).
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useAuth } from '../auth'
import { BRAND } from '../brand'
import { lempiras } from '../lib/format'
import { isInstalled } from '../lib/install'
import type { WalletSummary } from '../lib/types'
import { AccountIcon, walletRules } from './AccountShell'
import { BrandMark } from './Logo'

const SEEN_KEY = 'tutorial-cuenta-v1'
const OPEN_EVENT = 'tutorial-cuenta'

/** Abre el tutorial otra vez (el botón de «La app»). */
export const openAccountTutorial = () => window.dispatchEvent(new Event(OPEN_EVENT))

function seen() {
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}

function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, '1')
  } catch {
    // Sin almacenamiento (navegación privada): se vuelve a mostrar la próxima vez, no pasa nada.
  }
}

interface Slide {
  key: string
  art: ReactNode
  title: string
  text: ReactNode
}

/** Un QR de adorno (no es un código real): tres esquinas y un relleno fijo. */
function FakeQr() {
  const cells: [number, number][] = []
  for (let y = 0; y < 21; y++)
    for (let x = 0; x < 21; x++) {
      const corner = (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)
      if (!corner && (x * 7 + y * 13 + x * y) % 5 < 2) cells.push([x, y])
    }
  const finder = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <rect x={x} y={y} width={7} height={7} rx={1.6} fill="currentColor" />
      <rect x={x + 1} y={y + 1} width={5} height={5} rx={1} fill="var(--surface)" />
      <rect x={x + 2} y={y + 2} width={3} height={3} rx={0.6} fill="currentColor" />
    </g>
  )
  return (
    <svg viewBox="0 0 21 21" className="tut-qr-code" aria-hidden="true">
      {cells.map(([x, y]) => (
        <rect key={`${x}.${y}`} x={x + 0.08} y={y + 0.08} width={0.84} height={0.84} rx={0.25} fill="currentColor" />
      ))}
      {finder(0, 0)}
      {finder(14, 0)}
      {finder(0, 14)}
    </svg>
  )
}

/** La ruleta de adorno. */
function Wheel() {
  const slices = 8
  return (
    <svg viewBox="-50 -50 100 100" className="tut-wheel" aria-hidden="true">
      {Array.from({ length: slices }, (_, i) => {
        const a0 = (i / slices) * Math.PI * 2
        const a1 = ((i + 1) / slices) * Math.PI * 2
        const p = (a: number) => `${Math.cos(a) * 46} ${Math.sin(a) * 46}`
        return <path key={i} d={`M0 0 L${p(a0)} A46 46 0 0 1 ${p(a1)}Z`} className={i % 2 ? 'tut-wheel-a' : 'tut-wheel-b'} />
      })}
      <circle r={46} fill="none" className="tut-wheel-rim" />
      <circle r={9} className="tut-wheel-hub" />
    </svg>
  )
}

function buildSlides(wallet: WalletSummary | null, firstName: string | null): Slide[] {
  const rules = walletRules(wallet)
  const caja = rules.topup === 'caja'
  const negocio = rules.scope === 'negocio'
  const balance = wallet ? lempiras(wallet.balance_cents) : 'L 350.00'
  const points = (wallet?.points ?? 1240).toLocaleString('en-US')
  const level = wallet?.level.name ?? 'Bronce'
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)

  const slides: Slide[] = [
    {
      key: 'hola',
      title: firstName ? `¡Hola, ${firstName}!` : `Bienvenido a ${BRAND.name}`,
      text: (
        <>
          Esta es tu billetera: <strong>pagas con tu saldo</strong>, <strong>juntas puntos</strong> en cada compra y{' '}
          <strong>ganas premios</strong> en los comercios de la red. Te enseñamos cómo en un minuto.
        </>
      ),
      art: (
        <div className="tut-stage tut-stage-hola">
          <span className="tut-mark">
            <BrandMark size={44} />
          </span>
          <div className="tut-mini tut-float">
            <span className="tut-mini-label">Tu saldo</span>
            <strong className="tut-mini-big">{balance}</strong>
            <span className="tut-mini-row">
              <span className="tut-pill tut-pill-brand">Recargar</span>
              <span className="tut-pill">{points} puntos</span>
            </span>
          </div>
        </div>
      ),
    },
    caja
      ? {
          key: 'recarga',
          title: 'Recarga en caja',
          text: (
            <>
              Paga en efectivo en caja y muestra tu QR: el cajero te carga el saldo al momento.
              {negocio && ' Ese saldo es de ese negocio y lo usas ahí mismo.'}
            </>
          ),
          art: (
            <div className="tut-stage">
              <div className="tut-cash tut-float">
                <span>L</span>
                <strong>500</strong>
              </div>
              <span className="tut-arrow" aria-hidden="true">
                →
              </span>
              <div className="tut-mini tut-mini-sm">
                <span className="tut-mini-label">Saldo nuevo</span>
                <strong className="tut-mini-mid">+ L 500.00</strong>
                <span className="tut-mini-note">+50 puntos</span>
              </div>
            </div>
          ),
        }
      : {
          key: 'recarga',
          title: 'Recarga tu saldo',
          text: (
            <>
              Toca <strong>Recargar</strong> y elige el monto. También puedes recargar en efectivo en caja mostrando tu QR. Cada
              recarga te da puntos.
            </>
          ),
          art: (
            <div className="tut-stage">
              <div className="tut-mini tut-float">
                <span className="tut-mini-label">Monto</span>
                <span className="tut-chips">
                  <span className="tut-chip">L 200</span>
                  <span className="tut-chip tut-chip-on">L 500</span>
                  <span className="tut-chip">L 1,000</span>
                </span>
                <span className="tut-pill tut-pill-brand tut-pill-wide">Recargar L 500.00</span>
                <span className="tut-mini-note">Ganas 50 puntos</span>
              </div>
            </div>
          ),
        },
    {
      key: 'qr',
      title: 'Paga con tu QR',
      text: (
        <>
          En caja abre <strong>Mi QR</strong> ({BRAND.walletHome ? 'el botón redondo, abajo a la derecha' : 'el botón del centro, abajo'}) y muéstralo. Se cobra de tu saldo y, en el mismo
          paso, te suman tus sellos o puntos de ese comercio. El código cambia cada 30 segundos para que nadie lo copie.
        </>
      ),
      art: (
        <div className="tut-stage">
          <div className="tut-qr tut-float">
            <FakeQr />
            <span className="tut-ring" aria-hidden="true" />
          </div>
          <span className="tut-toast">
            <AccountIcon name="pago" size={16} /> Pagaste L 85.00 <em>+1 sello</em>
          </span>
        </div>
      ),
    },
    {
      key: 'nivel',
      title: 'Sube de nivel',
      text: (
        <>
          Ganas <strong>1 punto por cada L 10</strong> que recargas o pagas con tu saldo. Con más puntos subes de Bronce a
          Plata, Oro y Platino. Hoy tienes {points} puntos y vas en {level}.
        </>
      ),
      art: (
        <div className="tut-stage">
          <div className="tut-mini tut-levels tut-float">
            {[
              ['Bronce', '0'],
              ['Plata', '2,000'],
              ['Oro', '6,000'],
              ['Platino', '15,000'],
            ].map(([name, min], i) => (
              <span key={name} className={`tut-level${name === level ? ' tut-level-on' : ''}`} style={{ '--i': i } as CSSProperties}>
                <AccountIcon name="puntos" size={16} />
                <span>{name}</span>
                <span className="tut-level-min">{min}</span>
              </span>
            ))}
            <span className="tut-bar">
              <span style={{ width: `${Math.round((wallet?.level.progress ?? 0.62) * 100)}%` }} />
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'premios',
      title: 'Juega y gana',
      text: (
        <>
          En <strong>Premios</strong> están la ruleta y las rifas de tus tarjetas. En <strong>Inicio</strong> ves las
          promociones del momento y en <strong>Comercios</strong>, dónde usar tu saldo.
          {rules.transfer && ' Y puedes regalar saldo: envíalo a otro celular con Transferir.'}
        </>
      ),
      art: (
        <div className="tut-stage">
          <div className="tut-spin">
            <Wheel />
          </div>
          <span className="tut-toast tut-toast-top">
            <AccountIcon name="premios" size={16} /> ¡Ganaste un café!
          </span>
        </div>
      ),
    },
  ]

  if (!isInstalled()) {
    slides.push({
      key: 'instalar',
      title: 'Tenla a mano',
      text: ios ? (
        <>
          Agrégala a tu pantalla de inicio: toca <strong>Compartir</strong> en Safari y luego{' '}
          <strong>«Agregar a inicio»</strong>. Se abre como una app.
        </>
      ) : (
        <>
          Instálala en tu pantalla de inicio: en el menú del navegador toca <strong>«Instalar app»</strong> o{' '}
          <strong>«Agregar a la pantalla principal»</strong>. Se abre como una app.
        </>
      ),
      art: (
        <div className="tut-stage">
          <div className="tut-phone tut-float">
            <span className="tut-home-grid" aria-hidden="true">
              {Array.from({ length: 7 }, (_, i) => (
                <span key={i} />
              ))}
              <span className="tut-app-icon">
                <BrandMark size={26} />
              </span>
            </span>
          </div>
        </div>
      ),
    })
  }
  return slides
}

export default function AccountTutorial({ wallet }: { wallet: WalletSummary | null }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(() => !seen())
  const [index, setIndex] = useState(0)
  const touch = useRef<number | null>(null)
  const nextButton = useRef<HTMLButtonElement>(null)

  const firstName = user?.full_name?.trim().split(/\s+/)[0] ?? null
  const slides = buildSlides(wallet, firstName)
  const last = index === slides.length - 1

  const close = useCallback(() => {
    markSeen()
    setOpen(false)
  }, [])

  useEffect(() => {
    const onOpen = () => {
      setIndex(0)
      setOpen(true)
    }
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_EVENT, onOpen)
  }, [])

  useEffect(() => {
    if (!open) return
    // El foco va al botón sin marcarlo (en el teléfono, el contorno se ve como un error)
    nextButton.current?.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, slides.length - 1))
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    document.body.classList.add('tut-open')
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.classList.remove('tut-open')
    }
  }, [open, close, slides.length])

  if (!open) return null
  const slide = slides[Math.min(index, slides.length - 1)]

  return (
    <div
      className="tut"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tut-title"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current === null) return
        const dx = e.changedTouches[0].clientX - touch.current
        touch.current = null
        if (dx < -50) setIndex((i) => Math.min(i + 1, slides.length - 1))
        if (dx > 50) setIndex((i) => Math.max(i - 1, 0))
      }}
    >
      <div className="tut-in">
        <div className="tut-top">
          <span className="tut-count">
            {index + 1} de {slides.length}
          </span>
          <button type="button" className="link-btn" onClick={close}>
            Saltar
          </button>
        </div>

        {/* La clave hace que cada pantalla entre con su animación */}
        <div className="tut-slide" key={slide.key}>
          {slide.art}
          <h2 id="tut-title">{slide.title}</h2>
          <p>{slide.text}</p>
        </div>

        <div className="tut-dots" role="tablist" aria-label="Pantallas del tutorial">
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Pantalla ${i + 1}: ${s.title}`}
              className={i === index ? 'on' : undefined}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>

        <div className="tut-actions">
          {index > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => setIndex(index - 1)}>
              Atrás
            </button>
          )}
          <button ref={nextButton} type="button" className="btn btn-primary btn-big" onClick={() => (last ? close() : setIndex(index + 1))}>
            {last ? 'Empezar' : 'Siguiente'}
          </button>
        </div>
      </div>
    </div>
  )
}
