// Demo abierta (marcas con `demo` en brand.json y DEMO_OPEN en su API): entrar sin correo a la cuenta compartida.
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { BRAND, OPERATOR } from '../brand'
import { api } from '../lib/api'
import { appUrl } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { DemoInfo, User } from '../lib/types'
import { TourButton } from './Tour'

/**
 * Los accesos de la demo (back office, panel, vista del cliente y, en las marcas con billetera, la app del cliente) y el
 * enlace para unirse como cliente.
 */
export function DemoAccess({
  title = 'Prueba la demo sin registrarte',
  onSession,
}: {
  title?: string
  /** Quien ya redirige al tener sesión (la página de entrar) decide a dónde ir; si no, se navega aquí. */
  onSession?: (to: '/bo' | '/panel' | '/cuenta', token: string, user: User) => void
}) {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const { data: info, status } = useApi<DemoInfo>('/demo/info')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Sin DEMO_OPEN en la API, estas rutas no existen: no se ofrece nada.
  if (status === 404) return null

  async function enter(to: '/bo' | '/panel') {
    setBusy(to)
    setError(null)
    try {
      const res = await api<{ token: string; user: User }>('/demo/session', { method: 'POST' })
      if (onSession) onSession(to, res.token, res.user)
      else {
        signIn(res.token, res.user)
        navigate(to)
      }
    } catch (err) {
      setError((err as Error).message)
      setBusy(null)
    }
  }

  // La app del cliente: entra con la cuenta de prueba (Andrea Paz) a su billetera.
  async function customerApp() {
    setBusy('/cuenta')
    setError(null)
    try {
      const res = await api<{ token: string; user: User }>('/demo/customer-session', { method: 'POST' })
      if (onSession) onSession('/cuenta', res.token, res.user)
      else {
        signIn(res.token, res.user)
        navigate('/cuenta')
      }
    } catch (err) {
      setError((err as Error).message)
      setBusy(null)
    }
  }

  async function customer() {
    setBusy('card')
    setError(null)
    try {
      const { card_id } = info ?? (await api<DemoInfo>('/demo/info'))
      navigate(`/tarjeta/${card_id}`)
    } catch (err) {
      setError((err as Error).message)
      setBusy(null)
    }
  }

  return (
    <div className="demo-access">
      <strong>{title}</strong>
      <div className="demo-tour">
        <TourButton label="Ver el recorrido guiado (2 min)" onSession={onSession} />
        <Link className="small" to="/guia" style={{ fontWeight: 600 }}>
          Cómo se usa, paso a paso ›
        </Link>
      </div>
      <span className="small muted">O entra directo a una vista:</span>
      <div className={`demo-options${BRAND.wallet ? ' demo-options-4' : ''}`}>
        <button type="button" className="demo-option" disabled={busy !== null} onClick={() => enter('/bo')}>
          <strong>{busy === '/bo' ? 'Entrando…' : `Back office de ${OPERATOR}`}</strong>
          <span>Toda la red: comercios, clientes y ventas</span>
        </button>
        <button type="button" className="demo-option" disabled={busy !== null} onClick={() => enter('/panel')}>
          <strong>{busy === '/panel' ? 'Entrando…' : 'Panel del comercio'}</strong>
          <span>Tablero, programas, promociones y ruleta</span>
        </button>
        <button type="button" className="demo-option" disabled={busy !== null} onClick={customer}>
          <strong>{busy === 'card' ? 'Abriendo…' : 'Vista del cliente'}</strong>
          <span>Su tarjeta, su QR y la ruleta de premios</span>
        </button>
        {BRAND.wallet && (
          <button type="button" className="demo-option" disabled={busy !== null} onClick={customerApp}>
            <strong>{busy === '/cuenta' ? 'Entrando…' : 'App del cliente'}</strong>
            <span>Su saldo, sus puntos, el QR para pagar y su estado de cuenta</span>
          </button>
        )}
      </div>
      {error && <p className="notice notice-error" style={{ margin: 0 }}>{error}</p>}
      {info && (
        <Link className="small" to={`/unete/${info.join_slug}`} style={{ justifySelf: 'start', fontWeight: 600 }}>
          Unirme como cliente nuevo ›
        </Link>
      )}
    </div>
  )
}

/** Franja del panel cuando se entra con la cuenta de la demo: reiniciar los datos, ver como cliente y back office. */
export function DemoStrip({ onReset }: { onReset: () => Promise<void> | void }) {
  const { data: info, reload } = useApi<DemoInfo>('/demo/info')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function reset() {
    if (!window.confirm('¿Reiniciar la demo? Se borra todo lo que se cambió y vuelven los datos de ejemplo.')) return
    setBusy(true)
    setError(null)
    try {
      await api('/demo/reset', { method: 'POST' })
      await Promise.all([onReset(), reload()])
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  return (
    <section className="demo-strip no-print" aria-label="Demo">
      <span>
        <strong>Estás en la demo.</strong> <span className="small muted">Los datos son de ejemplo y los comparte quien la pruebe.</span>
      </span>
      <span className="row" style={{ gap: 8 }}>
        <button className="btn btn-ghost" disabled={busy} onClick={reset}>
          {busy ? 'Reiniciando…' : 'Reiniciar datos'}
        </button>
        {info && (
          <a className="btn btn-ghost" href={appUrl(`tarjeta/${info.card_id}`)} target="_blank" rel="noreferrer">
            Ver como cliente
          </a>
        )}
        <Link className="btn btn-ghost" to="/bo">
          Back office
        </Link>
        <TourButton className="btn btn-ghost" label="Recorrido guiado" />
      </span>
      {error && <p className="notice notice-error" style={{ margin: 0, flexBasis: '100%' }}>{error}</p>}
    </section>
  )
}
