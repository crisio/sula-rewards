// Mi QR: el código para pagar en caja con el saldo (y sumar el programa del comercio en el mismo escaneo). Vale 30 s:
// se pide otro un poco antes de que venza, con la cuenta regresiva. Con la pestaña escondida no se piden códigos.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../auth'
import { AccountTitle, LoadError, useAccount, walletRules } from '../../components/AccountShell'
import Qr from '../../components/Qr'
import { api } from '../../lib/api'
import { lempiras } from '../../lib/format'
import type { PayCode } from '../../lib/types'

/** Se pide el código nuevo 3 s antes de que venza el que se ve. */
const RENEW_BEFORE_MS = 3_000
const DEFAULT_TTL_MS = 30_000

function useVisible() {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden')
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])
  return visible
}

/** El código para pagar en caja: lo pide, lo renueva antes de que venza y lleva la cuenta regresiva. */
export function usePayCode() {
  const { reloadWallet } = useAccount()
  const visible = useVisible()
  const [code, setCode] = useState<string | null>(null)
  // Cuándo vence en el reloj de este teléfono (si su hora no coincide con la del servidor, se toman los 30 s).
  const [expiresAt, setExpiresAt] = useState(0)
  const [ttl, setTtl] = useState(DEFAULT_TTL_MS)
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const [fetching, setFetching] = useState(false)
  const request = useRef(0)
  const reloadRef = useRef(reloadWallet)
  reloadRef.current = reloadWallet

  const fetchCode = useCallback(async () => {
    const id = ++request.current
    setFetching(true)
    setError(null)
    try {
      const res = await api<PayCode>('/me/wallet/pay-code', { method: 'POST' })
      if (id !== request.current) return
      const left = Date.parse(res.expires_at) - Date.now()
      const life = left > RENEW_BEFORE_MS + 2_000 && left <= 60_000 ? left : DEFAULT_TTL_MS
      setCode(res.code)
      setTtl(life)
      setExpiresAt(Date.now() + life)
      setNow(Date.now())
      // El saldo también se pide otra vez: si acaba de pagar en caja, aquí se ve.
      void reloadRef.current()
    } catch (err) {
      if (id !== request.current) return
      setError((err as Error).message)
      setCode(null)
    }
    setFetching(false)
  }, [])

  // Con la pestaña a la vista: se pide un código si no hay o ya toca, y se programa el siguiente.
  useEffect(() => {
    if (!visible || error) return
    const wait = expiresAt - RENEW_BEFORE_MS - Date.now()
    if (wait <= 0) {
      if (!fetching) void fetchCode()
      return
    }
    const timer = window.setTimeout(() => void fetchCode(), wait)
    return () => window.clearTimeout(timer)
  }, [visible, expiresAt, error, fetching, fetchCode])

  // La cuenta regresiva (solo a la vista).
  useEffect(() => {
    if (!visible) return
    setNow(Date.now())
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [visible])

  // Al salir de la pantalla se olvida cualquier respuesta pendiente.
  useEffect(() => () => void ++request.current, [])

  const fresh = Boolean(code) && now < expiresAt
  const renewIn = Math.max(0, Math.ceil((expiresAt - RENEW_BEFORE_MS - now) / 1000))
  const share = Math.max(0, Math.min(1, (expiresAt - RENEW_BEFORE_MS - now) / (ttl - RENEW_BEFORE_MS)))
  return { code, fresh, error, visible, renewIn, share, fetchCode }
}

export default function PayQr() {
  const { user } = useAuth()
  const { wallet } = useAccount()
  const { code, fresh, error, visible, renewIn, share, fetchCode } = usePayCode()

  return (
    <div className="stack">
      <AccountTitle title="Mi QR">Muéstralo en caja para pagar con tu saldo, recargar en efectivo y sumar tus premios.</AccountTitle>
      <section className="panel stack acct-pay" aria-label="Código para pagar">
        <div className={`qr-box acct-qr${fresh ? '' : ' acct-qr-wait'}`}>
          {fresh && code ? (
            <Qr value={code} alt="Tu código para pagar en caja" size={560} />
          ) : (
            <div className="acct-qr-empty">{error ? 'Sin código' : 'Generando tu código…'}</div>
          )}
        </div>
        {error ? (
          <LoadError message={`No pudimos generar tu código. ${error}`} onRetry={() => void fetchCode()} />
        ) : (
          <div className="stack" style={{ gap: 6 }}>
            <div className="acct-timer" aria-hidden="true">
              <span style={{ width: `${fresh ? share * 100 : 0}%` }} />
            </div>
            <p className="small muted center" style={{ margin: 0 }}>
              {!visible ? 'En pausa mientras no ves esta pantalla.' : fresh ? `Se renueva solo en ${renewIn} s` : 'Generando un código nuevo…'}
            </p>
          </div>
        )}
        <dl className="acct-facts">
          {user?.full_name && (
            <div>
              <dt>A nombre de</dt>
              <dd>{user.full_name}</dd>
            </div>
          )}
          <div>
            <dt>{walletRules(wallet).scope === 'negocio' ? 'Tu saldo en total' : 'Saldo disponible'}</dt>
            <dd>{wallet ? lempiras(wallet.balance_cents) : '…'}</dd>
          </div>
          {wallet && (
            <div>
              <dt>Nivel</dt>
              <dd>{wallet.level.name}</dd>
            </div>
          )}
        </dl>
      </section>
      <p className="small muted center" style={{ margin: 0 }}>
        Cada código vale 30 segundos. No lo compartas por mensaje: es para pagar en persona.
      </p>
    </div>
  )
}
