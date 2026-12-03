// Recargar saldo. Donde el dinero es real (Sula, `topup` = `caja`) se recarga en efectivo en la caja del negocio: aquí
// solo se explica cómo, y nunca aparece el pago de prueba. En ClinPays (`topup` = `demo`) hay pago de prueba (método
// «demo»). En ningún caso se piden ni se guardan datos de tarjeta.
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AccountTitle, LoadError, useAccount, walletRules } from '../../components/AccountShell'
import { OPERATOR } from '../../brand'
import { api } from '../../lib/api'
import { lempiras, num, parseLempiras } from '../../lib/format'
import type { TopUpResult } from '../../lib/types'

// Las reglas de la API: de L 200 a L 2,000 por vez y un saldo de hasta L 20,000.
const MIN_CENTS = 20_000
const MAX_CENTS = 200_000
const MAX_BALANCE_CENTS = 2_000_000
const PRESETS = [20_000, 50_000, 100_000, 200_000]

/** 1 punto por cada L 10. */
export const pointsFor = (cents: number) => Math.floor(cents / 1000)

function DemoTopUp() {
  const { wallet, setWallet, reloadWallet } = useAccount()
  const [preset, setPreset] = useState<number | null>(50_000)
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<(TopUpResult & { amount: number }) | null>(null)

  const cents = preset ?? (custom.trim() ? parseLempiras(custom) : null)
  let problem: string | null = null
  if (!preset && custom.trim() && cents === null) problem = 'Escribe el monto en lempiras, por ejemplo 750.'
  else if (cents !== null && (cents < MIN_CENTS || cents > MAX_CENTS)) problem = `Puedes recargar de ${lempiras(MIN_CENTS)} a ${lempiras(MAX_CENTS)} por vez.`
  else if (cents !== null && wallet && wallet.balance_cents + cents > MAX_BALANCE_CENTS)
    problem = `Tu saldo puede llegar hasta ${lempiras(MAX_BALANCE_CENTS)}. Hoy puedes recargar hasta ${lempiras(Math.max(0, MAX_BALANCE_CENTS - wallet.balance_cents))}.`

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (cents === null || problem) return
    setBusy(true)
    setError(null)
    try {
      const res = await api<TopUpResult>('/me/wallet/topup', { method: 'POST', json: { amount_cents: cents, method: 'demo' } })
      setResult({ ...res, amount: cents })
      setWallet((w) => (w ? { ...w, balance_cents: res.balance_cents, points: res.points, lifetime_points: w.lifetime_points + res.points_earned } : w))
      // El nivel lo calcula la API: se pide otra vez.
      void reloadWallet()
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  if (result) {
    return (
      <div className="stack">
        <AccountTitle title="Recarga lista" back={{ to: '/cuenta', label: 'Inicio' }} />
        <section className="panel stack" aria-live="polite">
          <p className="notice notice-success" style={{ margin: 0 }}>
            ¡Listo! Recargaste {lempiras(result.amount)}.
          </p>
          <dl className="acct-facts">
            <div>
              <dt>Tu saldo</dt>
              <dd>{lempiras(result.balance_cents)}</dd>
            </div>
            <div>
              <dt>Puntos ganados</dt>
              <dd>+{num(result.points_earned)}</dd>
            </div>
            <div>
              <dt>Tus puntos</dt>
              <dd>{num(result.points)}</dd>
            </div>
          </dl>
          <div className="acct-actions">
            <Link className="btn btn-primary" to="/cuenta">
              Ir al inicio
            </Link>
            <button type="button" className="btn btn-ghost" onClick={() => setResult(null)}>
              Hacer otra recarga
            </button>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="stack">
      <AccountTitle title="Recargar saldo" back={{ to: '/cuenta', label: 'Inicio' }}>
        {wallet ? (
          <>
            Tu saldo: <b className="acct-num">{lempiras(wallet.balance_cents)}</b>
          </>
        ) : (
          'Elige cuánto quieres recargar.'
        )}
      </AccountTitle>
      <form className="panel stack" onSubmit={submit} noValidate>
        <fieldset className="acct-fieldset">
          <legend>Monto</legend>
          <div className="acct-amounts" role="group" aria-label="Montos rápidos">
            {PRESETS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={preset === value}
                onClick={() => {
                  setPreset(value)
                  setCustom('')
                }}
              >
                {lempiras(value).replace('.00', '')}
              </button>
            ))}
          </div>
          <label className="field">
            <span>Otro monto</span>
            <span className="input-prefix">
              <span>L</span>
              <input
                className="input"
                inputMode="decimal"
                autoComplete="off"
                placeholder="De 200 a 2,000"
                value={custom}
                aria-invalid={Boolean(problem) || undefined}
                onChange={(e) => {
                  setCustom(e.target.value)
                  setPreset(null)
                }}
                onFocus={() => {
                  if (!custom) setPreset(null)
                }}
              />
            </span>
          </label>
        </fieldset>

        <fieldset className="acct-fieldset">
          <legend>Cómo pagas</legend>
          <label className="acct-method">
            <input type="radio" name="metodo" value="demo" checked readOnly />
            <span>
              <strong>Pago de prueba (demo)</strong>
              <span className="small muted">No se cobra nada: sirve para probar la billetera. La recarga real será con la pasarela de {OPERATOR}.</span>
            </span>
          </label>
        </fieldset>

        {problem && <p className="notice notice-error" style={{ margin: 0 }}>{problem}</p>}
        {!problem && cents !== null && (
          <p className="small" style={{ margin: 0 }}>
            Con esta recarga ganas <b className="acct-num">{num(pointsFor(cents))}</b> puntos.
          </p>
        )}
        {error && <p className="notice notice-error" style={{ margin: 0 }} role="alert">{error}</p>}
        <button className="btn btn-primary btn-big btn-block" disabled={busy || cents === null || Boolean(problem)}>
          {busy ? 'Recargando…' : cents !== null && !problem ? `Recargar ${lempiras(cents)}` : 'Recargar'}
        </button>
      </form>
    </div>
  )
}

/** Lo que se puede recargar en caja por vez (las reglas de la API). */
const CASH_MIN_CENTS = 1_000
const CASH_MAX_CENTS = 500_000

/** Recargar en efectivo en caja: los tres pasos y el QR. */
function CashTopUp({ perBusiness }: { perBusiness: boolean }) {
  return (
    <div className="stack">
      <AccountTitle title="Recargar saldo" back={{ to: '/cuenta', label: 'Inicio' }}>
        Se recarga en efectivo, en la caja del negocio.
      </AccountTitle>
      <section className="panel stack" aria-labelledby="como-recargar">
        <h2 id="como-recargar">Cómo recargar en caja</h2>
        <ol className="acct-steps">
          <li>
            <strong>Paga en efectivo</strong>
            <span className="small muted">
              Dile al cajero cuánto quieres recargar: de {lempiras(CASH_MIN_CENTS)} a {lempiras(CASH_MAX_CENTS)} por vez.
            </span>
          </li>
          <li>
            <strong>Muestra tu QR</strong>
            <span className="small muted">El cajero lo escanea y te carga el saldo al momento.</span>
          </li>
          <li>
            <strong>Listo</strong>
            <span className="small muted">
              {perBusiness
                ? 'El saldo es de ese negocio: lo usas ahí mismo para pagar con tu QR.'
                : 'Ya puedes pagar con tu saldo en los comercios de la red.'}{' '}
              Ganas 1 punto por cada L 10 que recargas.
            </span>
          </li>
        </ol>
        <Link className="btn btn-primary btn-big btn-block" to="/cuenta/qr">
          Mostrar mi QR
        </Link>
      </section>
    </div>
  )
}

export default function TopUp() {
  const { wallet, walletError, reloadWallet } = useAccount()
  // Hasta saber cómo se recarga en esta marca no se muestra nada: el pago de prueba no puede salir donde el dinero es real.
  if (!wallet) {
    return (
      <div className="stack">
        <AccountTitle title="Recargar saldo" back={{ to: '/cuenta', label: 'Inicio' }} />
        {walletError ? <LoadError message={walletError} onRetry={() => void reloadWallet()} /> : <p className="muted">Cargando…</p>}
      </div>
    )
  }
  const rules = walletRules(wallet)
  return rules.topup === 'caja' ? <CashTopUp perBusiness={rules.scope === 'negocio'} /> : <DemoTopUp />
}
