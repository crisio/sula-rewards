// Caja: cobrar con el saldo de la billetera del cliente (su QR «CPW1.…» de la app, que vale 30 s). En el mismo paso la
// API le suma el programa del negocio (sello, puntos o cashback) y aquí se ve el resultado.
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useBusinesses } from '../lib/business'
import { lempiras, num, parseLempiras } from '../lib/format'
import type { WalletChargeResult, WalletLookup } from '../lib/types'

/** Los códigos de pago de la billetera empiezan así. */
export const isWalletCode = (text: string) => text.startsWith('CPW1.')

/** Cuándo vence el código (CPW1.<usuario>.<vence_ms>.<firma>), o null si no se puede leer. */
function expiryOf(code: string) {
  const ms = Number(code.split('.')[2])
  return Number.isFinite(ms) && ms > 0 ? ms : null
}

export default function WalletCharge({
  code,
  initialAmount = '',
  onRescan,
}: {
  code: string
  /** El monto que ya se había escrito (si el código venció y se escaneó otra vez). */
  initialAmount?: string
  /** Volver a la cámara, conservando el monto escrito. */
  onRescan: (amount: string) => void
}) {
  const { current, businesses, error: businessError } = useBusinesses()
  const [lookup, setLookup] = useState<WalletLookup | null>(null)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [amount, setAmount] = useState(initialAmount)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<WalletChargeResult | null>(null)
  const [now, setNow] = useState(() => Date.now())
  // La cuenta regresiva solo si el reloj de este equipo coincide con el del servidor (si no, decide la API).
  const [expires] = useState(() => {
    const ms = expiryOf(code)
    const left = ms ? ms - Date.now() : -1
    return ms && left > 0 && left <= 35_000 ? ms : null
  })

  // Quién es, con su saldo y su nivel, apenas se escanea.
  useEffect(() => {
    if (!current) return
    let alive = true
    setLookup(null)
    setLookupError(null)
    api<WalletLookup>(`/businesses/${current.id}/wallet/lookup`, { method: 'POST', json: { code } }).then(
      (res) => alive && setLookup(res),
      (err: Error) => alive && setLookupError(err.message),
    )
    return () => {
      alive = false
    }
  }, [code, current])

  // La cuenta regresiva del código (no se necesita después de cobrar).
  useEffect(() => {
    if (result || !expires) return
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [result, expires])

  const cents = parseLempiras(amount)
  const left = expires ? Math.max(0, Math.ceil((expires - now) / 1000)) : null
  // También si la API dice que venció («Ese código ya venció…»).
  const expired = left === 0 || Boolean(error && /venci/i.test(error))
  const short = lookup && cents !== null && cents > lookup.balance_cents

  async function charge(e: FormEvent) {
    e.preventDefault()
    if (!current || cents === null) return
    setBusy(true)
    setError(null)
    try {
      setResult(await api<WalletChargeResult>(`/businesses/${current.id}/wallet/charge`, { method: 'POST', json: { code, amount_cents: cents } }))
      navigator.vibrate?.(80)
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  if (businessError) return <p className="notice notice-error">{businessError}</p>
  if (businesses && !current) {
    return (
      <div className="panel stack">
        <p className="muted" style={{ margin: 0 }}>
          Primero crea tu negocio en el panel para cobrar con la billetera.
        </p>
        <Link className="btn btn-ghost" to="/panel">
          Ir al panel
        </Link>
      </div>
    )
  }

  if (result) {
    return (
      <div className="stack">
        <h1 style={{ fontSize: 24 }}>Cobro listo</h1>
        <section className="panel stack" aria-live="polite">
          <p className="notice notice-success" style={{ margin: 0 }}>
            Cobraste {lempiras(result.charged_cents)} del saldo de {result.customer.name}.
          </p>
          <dl className="acct-facts">
            <div>
              <dt>Saldo que le queda</dt>
              <dd>{lempiras(result.balance_cents)}</dd>
            </div>
            <div>
              <dt>Puntos de su billetera</dt>
              <dd>+{num(result.points_earned)}</dd>
            </div>
            {result.loyalty && (
              <div>
                <dt>En tu programa</dt>
                <dd>{result.loyalty}</dd>
              </div>
            )}
          </dl>
          {!result.loyalty && (
            <p className="small muted" style={{ margin: 0 }}>
              No se le sumó a ningún programa: tu negocio no tiene uno activo o el cliente no tiene celular en su cuenta.
            </p>
          )}
          <div className="acct-actions">
            <button type="button" className="btn btn-primary" onClick={() => onRescan('')}>
              Escanear otro
            </button>
            {result.card && (
              <Link className="btn btn-ghost" to={`/panel/tarjetas/${result.card.id}`}>
                Ver su tarjeta
              </Link>
            )}
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="stack">
      <div>
        <h1 style={{ fontSize: 24 }}>Cobrar con saldo</h1>
        <p className="muted" style={{ margin: 0 }}>
          El cliente paga con el saldo de su billetera y en el mismo paso suma en tu programa.
        </p>
      </div>
      <section className="panel stack">
        {!lookup && !lookupError && <p className="muted" style={{ margin: 0 }}>Buscando la billetera…</p>}
        {lookupError && (
          <>
            <p className="notice notice-error" style={{ margin: 0 }} role="alert">
              {lookupError}
            </p>
            <button type="button" className="btn btn-primary btn-block" onClick={() => onRescan(amount)}>
              Escanear de nuevo
            </button>
          </>
        )}
        {lookup && (
          <form className="stack" onSubmit={charge} noValidate>
            <div className="charge-who">
              <strong>{lookup.customer.name}</strong>
              <span className="small muted meta">
                <span>Nivel {lookup.level.name}</span>
                <span>
                  Saldo <b className="acct-num">{lempiras(lookup.balance_cents)}</b>
                </span>
              </span>
            </div>
            <label className="field">
              <span>Monto a cobrar</span>
              <span className="input-prefix">
                <span>L</span>
                <input className="input" inputMode="decimal" autoComplete="off" autoFocus placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </span>
            </label>
            {left !== null && !error && (
              <p className={`small${expired ? '' : ' muted'}`} style={{ margin: 0 }}>
                {expired ? 'El código ya venció: pídele que abra su QR de nuevo y escanéalo otra vez.' : `El código vence en ${left} s.`}
              </p>
            )}
            {short && <p className="notice notice-error" style={{ margin: 0 }}>No le alcanza: tiene {lempiras(lookup.balance_cents)}.</p>}
            {error && (
              <p className="notice notice-error" style={{ margin: 0 }} role="alert">
                {error}
              </p>
            )}
            {expired ? (
              <button type="button" className="btn btn-primary btn-big btn-block" onClick={() => onRescan(amount)}>
                Escanear de nuevo
              </button>
            ) : (
              <button className="btn btn-primary btn-big btn-block" disabled={busy || cents === null || Boolean(short)}>
                {busy ? 'Cobrando…' : cents !== null ? `Cobrar ${lempiras(cents)} con saldo` : 'Cobrar con saldo'}
              </button>
            )}
          </form>
        )}
      </section>
      <Link className="btn btn-ghost" to="/panel">
        Cancelar
      </Link>
    </div>
  )
}
