// Caja de la billetera, con el QR «CPW1.…» del cliente (de su app, vale 30 s). Dos acciones con control segmentado:
// «Cobrar con saldo» (en el mismo paso la API le suma el programa del negocio: sello, puntos o cashback) y «Recargar
// efectivo» (el cliente paga en efectivo y se le carga el saldo; en Sula ese saldo es de este negocio).
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useBusinesses } from '../lib/business'
import { lempiras, num, parseLempiras } from '../lib/format'
import type { WalletCashTopUpResult, WalletChargeResult, WalletLookup } from '../lib/types'

/** Los códigos de pago de la billetera empiezan así. */
export const isWalletCode = (text: string) => text.startsWith('CPW1.')

/** La recarga en efectivo: de L 10 a L 5,000 por vez, y un saldo de hasta L 20,000 (las reglas de la API). */
const CASH_MIN_CENTS = 1_000
const CASH_MAX_CENTS = 500_000
const MAX_BALANCE_CENTS = 2_000_000

type Mode = 'cobrar' | 'recargar'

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
  const [mode, setMode] = useState<Mode>('cobrar')
  const [loaded, setLoaded] = useState<WalletCashTopUpResult | null>(null)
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
    if (result || loaded || !expires) return
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [result, loaded, expires])

  const cents = parseLempiras(amount)
  const left = expires ? Math.max(0, Math.ceil((expires - now) / 1000)) : null
  // También si la API dice que venció («Ese código ya venció…»).
  const expired = left === 0 || Boolean(error && /venci/i.test(error))
  const short = mode === 'cobrar' && lookup && cents !== null && cents > lookup.balance_cents
  // Al recargar: el monto por vez y el saldo máximo.
  let cashProblem: string | null = null
  if (mode === 'recargar' && cents !== null && lookup) {
    if (cents < CASH_MIN_CENTS || cents > CASH_MAX_CENTS) cashProblem = `La recarga es de ${lempiras(CASH_MIN_CENTS)} a ${lempiras(CASH_MAX_CENTS)}.`
    else if (lookup.balance_cents + cents > MAX_BALANCE_CENTS) cashProblem = `Su saldo no puede pasar de ${lempiras(MAX_BALANCE_CENTS)}.`
  }
  const perBusiness = lookup?.scope === 'negocio'

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!current || cents === null || short || cashProblem) return
    setBusy(true)
    setError(null)
    try {
      if (mode === 'cobrar') {
        setResult(await api<WalletChargeResult>(`/businesses/${current.id}/wallet/charge`, { method: 'POST', json: { code, amount_cents: cents } }))
      } else {
        setLoaded(await api<WalletCashTopUpResult>(`/businesses/${current.id}/wallet/topup`, { method: 'POST', json: { code, amount_cents: cents } }))
      }
      navigator.vibrate?.(80)
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  function choose(next: Mode) {
    setMode(next)
    setError(null)
  }

  if (businessError) return <p className="notice notice-error">{businessError}</p>
  if (businesses && !current) {
    return (
      <div className="panel stack">
        <p className="muted" style={{ margin: 0 }}>
          Primero crea tu negocio en el panel para cobrar o recargar con la billetera.
        </p>
        <Link className="btn btn-ghost" to="/panel">
          Ir al panel
        </Link>
      </div>
    )
  }

  if (loaded) {
    return (
      <div className="stack">
        <h1 style={{ fontSize: 24 }}>Recarga lista</h1>
        <section className="panel stack" aria-live="polite">
          <p className="notice notice-success" style={{ margin: 0 }}>
            Cargaste {lempiras(loaded.loaded_cents)} en efectivo al saldo de {loaded.customer.name}.
          </p>
          <dl className="acct-facts">
            <div>
              <dt>{perBusiness ? 'Su saldo aquí' : 'Su saldo'}</dt>
              <dd>{lempiras(loaded.balance_cents)}</dd>
            </div>
            <div>
              <dt>Puntos de su billetera</dt>
              <dd>+{num(loaded.points_earned)}</dd>
            </div>
          </dl>
          <div className="acct-actions">
            <button type="button" className="btn btn-primary" onClick={() => onRescan('')}>
              Escanear otro
            </button>
          </div>
        </section>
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
        <h1 style={{ fontSize: 24 }}>{mode === 'cobrar' ? 'Cobrar con saldo' : 'Recargar efectivo'}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {mode === 'cobrar'
            ? 'El cliente paga con el saldo de su billetera y en el mismo paso suma en tu programa.'
            : perBusiness
              ? 'El cliente te paga en efectivo y le cargas ese saldo. Solo lo puede usar en tu negocio.'
              : 'El cliente te paga en efectivo y le cargas ese saldo en su billetera.'}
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
          <form className="stack" onSubmit={submit} noValidate>
            <div className="charge-who">
              <strong>{lookup.customer.name}</strong>
              <span className="small muted meta">
                <span>Nivel {lookup.level.name}</span>
                <span>
                  {perBusiness ? 'Saldo aquí' : 'Saldo'} <b className="acct-num">{lempiras(lookup.balance_cents)}</b>
                </span>
              </span>
            </div>
            <div className="seg" role="group" aria-label="Qué quieres hacer" style={{ justifySelf: 'start' }}>
              <button type="button" aria-pressed={mode === 'cobrar'} onClick={() => choose('cobrar')}>
                Cobrar con saldo
              </button>
              <button type="button" aria-pressed={mode === 'recargar'} onClick={() => choose('recargar')}>
                Recargar efectivo
              </button>
            </div>
            <label className="field">
              <span>{mode === 'cobrar' ? 'Monto a cobrar' : 'Monto que recibes en efectivo'}</span>
              <span className="input-prefix">
                <span>L</span>
                <input
                  className="input"
                  inputMode="decimal"
                  autoComplete="off"
                  autoFocus
                  placeholder={mode === 'cobrar' ? '0.00' : 'De 10 a 5,000'}
                  value={amount}
                  aria-invalid={Boolean(short || cashProblem) || undefined}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </span>
            </label>
            {left !== null && !error && (
              <p className={`small${expired ? '' : ' muted'}`} style={{ margin: 0 }}>
                {expired ? 'El código ya venció: pídele que abra su QR de nuevo y escanéalo otra vez.' : `El código vence en ${left} s.`}
              </p>
            )}
            {short && <p className="notice notice-error" style={{ margin: 0 }}>No le alcanza: tiene {lempiras(lookup.balance_cents)}{perBusiness ? ' aquí' : ''}.</p>}
            {cashProblem && <p className="notice notice-error" style={{ margin: 0 }}>{cashProblem}</p>}
            {mode === 'recargar' && cents !== null && !cashProblem && (
              <p className="small muted" style={{ margin: 0 }}>
                Toca el botón solo cuando ya tengas el efectivo en la mano. Gana {num(Math.floor(cents / 1000))} {Math.floor(cents / 1000) === 1 ? 'punto' : 'puntos'}.
              </p>
            )}
            {error && (
              <p className="notice notice-error" style={{ margin: 0 }} role="alert">
                {error}
              </p>
            )}
            {expired ? (
              <button type="button" className="btn btn-primary btn-big btn-block" onClick={() => onRescan(amount)}>
                Escanear de nuevo
              </button>
            ) : mode === 'cobrar' ? (
              <button className="btn btn-primary btn-big btn-block" disabled={busy || cents === null || Boolean(short)}>
                {busy ? 'Cobrando…' : cents !== null ? `Cobrar ${lempiras(cents)} con saldo` : 'Cobrar con saldo'}
              </button>
            ) : (
              <button className="btn btn-primary btn-big btn-block" disabled={busy || cents === null || Boolean(cashProblem)}>
                {busy ? 'Recargando…' : cents !== null && !cashProblem ? `Recibí ${lempiras(cents)} en efectivo` : 'Recargar efectivo'}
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
