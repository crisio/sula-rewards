// Transferir saldo a otro celular con cuenta. Primero se revisa (a quién y cuánto) y luego se envía.
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AccountTitle, LoadError, useAccount, walletRules } from '../../components/AccountShell'
import { api } from '../../lib/api'
import { formatPhone, lempiras, parseLempiras } from '../../lib/format'
import type { TransferResult } from '../../lib/types'

/** 9999-0001, 504 9999 0001 o +50499990001 → +50499990001; null si no es un celular de Honduras. */
export function hondurasPhone(value: string) {
  let digits = value.replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('504')) digits = digits.slice(3)
  return /^[23789]\d{7}$/.test(digits) ? `+504${digits}` : null
}

function TransferForm() {
  const { wallet, setWallet, reloadWallet } = useAccount()
  const [phone, setPhone] = useState('')
  const [amount, setAmount] = useState('')
  const [touched, setTouched] = useState(false)
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<(TransferResult & { amount: number }) | null>(null)

  const to = hondurasPhone(phone)
  const cents = parseLempiras(amount)
  const problems: string[] = []
  if (touched && !to) problems.push('Escribe un celular de Honduras: 8 dígitos que empiezan con 2, 3, 7, 8 o 9.')
  if (touched && cents === null) problems.push('Escribe cuánto quieres enviar, por ejemplo 150.')
  if (to && wallet?.phone && to === wallet.phone) problems.push('Ese es tu propio celular.')
  if (cents !== null && wallet && cents > wallet.balance_cents) problems.push(`No te alcanza: tienes ${lempiras(wallet.balance_cents)}.`)
  const ready = Boolean(to) && cents !== null && problems.length === 0

  function next(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    setError(null)
    if (ready) setReview(true)
  }

  async function send() {
    if (!to || cents === null) return
    setBusy(true)
    setError(null)
    try {
      const res = await api<TransferResult>('/me/wallet/transfer', { method: 'POST', json: { phone: to, amount_cents: cents } })
      setResult({ ...res, amount: cents })
      setWallet((w) => (w ? { ...w, balance_cents: res.balance_cents } : w))
      void reloadWallet()
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  if (result) {
    return (
      <div className="stack">
        <AccountTitle title="Envío listo" back={{ to: '/cuenta', label: 'Inicio' }} />
        <section className="panel stack" aria-live="polite">
          <p className="notice notice-success" style={{ margin: 0 }}>
            Enviaste {lempiras(result.amount)} a {result.to.name}.
          </p>
          <dl className="acct-facts">
            <div>
              <dt>Tu saldo</dt>
              <dd>{lempiras(result.balance_cents)}</dd>
            </div>
          </dl>
          <div className="acct-actions">
            <Link className="btn btn-primary" to="/cuenta">
              Ir al inicio
            </Link>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setResult(null)
                setReview(false)
                setPhone('')
                setAmount('')
                setTouched(false)
              }}
            >
              Enviar a alguien más
            </button>
          </div>
        </section>
      </div>
    )
  }

  if (review && to && cents !== null) {
    return (
      <div className="stack">
        <AccountTitle title="Revisa tu envío" back={{ to: '/cuenta', label: 'Inicio' }} />
        <section className="panel stack">
          <dl className="acct-facts">
            <div>
              <dt>Envías</dt>
              <dd>{lempiras(cents)}</dd>
            </div>
            <div>
              <dt>Al celular</dt>
              <dd>{formatPhone(to)}</dd>
            </div>
            {wallet && (
              <div>
                <dt>Te queda</dt>
                <dd>{lempiras(wallet.balance_cents - cents)}</dd>
              </div>
            )}
          </dl>
          <p className="small muted" style={{ margin: 0 }}>
            Le llega al instante a su billetera y no se puede deshacer.
          </p>
          {error && <p className="notice notice-error" style={{ margin: 0 }} role="alert">{error}</p>}
          <div className="acct-actions">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void send()}>
              {busy ? 'Enviando…' : `Enviar ${lempiras(cents)}`}
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setReview(false)}>
              Cambiar
            </button>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="stack">
      <AccountTitle title="Transferir saldo" back={{ to: '/cuenta', label: 'Inicio' }}>
        {wallet ? (
          <>
            Tu saldo: <b className="acct-num">{lempiras(wallet.balance_cents)}</b>
          </>
        ) : (
          'Envía saldo a otro celular con cuenta.'
        )}
      </AccountTitle>
      <form className="panel stack" onSubmit={next} noValidate>
        <label className="field">
          <span>Celular de quien recibe</span>
          <span className="input-prefix">
            <span>+504</span>
            <input className="input" type="tel" inputMode="tel" autoComplete="off" placeholder="9999-0001" maxLength={14} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </span>
        </label>
        <label className="field">
          <span>Monto</span>
          <span className="input-prefix">
            <span>L</span>
            <input className="input" inputMode="decimal" autoComplete="off" placeholder="150.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </span>
        </label>
        {problems.length > 0 && (
          <div className="notice notice-error" role="alert">
            {problems.map((p) => (
              <p key={p} style={{ margin: 0 }}>
                {p}
              </p>
            ))}
          </div>
        )}
        <button className="btn btn-primary btn-big btn-block">Continuar</button>
      </form>
    </div>
  )
}

export default function Transfer() {
  const { wallet, walletError, reloadWallet } = useAccount()
  if (!wallet) {
    return (
      <div className="stack">
        <AccountTitle title="Transferir saldo" back={{ to: '/cuenta', label: 'Inicio' }} />
        {walletError ? <LoadError message={walletError} onRetry={() => void reloadWallet()} /> : <p className="muted">Cargando…</p>}
      </div>
    )
  }
  // Donde el saldo es de cada negocio no se puede enviar (la API también lo rechaza).
  if (!walletRules(wallet).transfer) {
    return (
      <div className="stack">
        <AccountTitle title="Transferir saldo" back={{ to: '/cuenta', label: 'Inicio' }} />
        <section className="panel stack">
          <p style={{ margin: 0 }}>Aquí no se puede enviar saldo: es de cada negocio y solo se usa donde lo cargaste.</p>
          <Link className="btn btn-ghost" to="/cuenta">
            Ir al inicio
          </Link>
        </section>
      </div>
    )
  }
  return <TransferForm />
}
