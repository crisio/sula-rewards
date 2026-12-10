// /app: el enlace directo a la app del cliente para demostrarla en el teléfono. En las marcas con demo y billetera entra
// solo con la cuenta de prueba (Andrea Paz) y abre su billetera, sin pasar por el inicio, el panel ni el back office.
// Si ya está adentro como ese cliente, va directo. En las demás marcas lleva a /cuenta (con su inicio de sesión normal).
import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { BRAND } from '../brand'
import { api } from '../lib/api'
import { isDemoCustomer } from '../lib/demo'
import type { User } from '../lib/types'

export default function DemoApp() {
  const { user, signIn } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)
  const demo = BRAND.demo && BRAND.wallet

  useEffect(() => {
    if (!demo || started.current) return
    started.current = true
    if (isDemoCustomer(user)) {
      navigate('/cuenta', { replace: true })
      return
    }
    api<{ token: string; user: User }>('/demo/customer-session', { method: 'POST' })
      .then((res) => {
        signIn(res.token, res.user)
        navigate('/cuenta', { replace: true })
      })
      .catch((err: Error) => setError(err.message))
  }, [demo, user, signIn, navigate])

  if (!demo) return <Navigate to="/cuenta" replace />
  return (
    <main className="page narrow" style={{ paddingTop: 80 }}>
      {error ? (
        <div className="panel stack">
          <h2>No pudimos abrir la app</h2>
          <p className="notice notice-error" style={{ margin: 0 }}>{error}</p>
          <button type="button" className="btn btn-primary" onClick={() => location.reload()}>
            Intentar de nuevo
          </button>
        </div>
      ) : (
        <p className="center muted">Abriendo la app de {BRAND.name}…</p>
      )}
    </main>
  )
}
