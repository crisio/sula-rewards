// Cargar una gift card con el saldo de la billetera: se elige la tarjeta, el monto y se confirma. Solo donde el saldo es
// de toda la red (en «negocio» la gift card se recarga en la caja de su negocio; la API también lo rechaza).
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AccountTitle, LoadError, useAccount, walletRules } from '../../components/AccountShell'
import { api } from '../../lib/api'
import { lempiras, parseLempiras } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import type { CardView, GiftCardLoadResult } from '../../lib/types'

const BACK = { to: '/cuenta', label: 'Inicio' }

function LoadForm({ cards }: { cards: CardView[] }) {
  const { wallet, setWallet, reloadWallet } = useAccount()
  const [params] = useSearchParams()
  const [cardId, setCardId] = useState(cards.find((c) => c.id === params.get('tarjeta'))?.id ?? cards[0].id)
  const [amount, setAmount] = useState('')
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<GiftCardLoadResult | null>(null)

  const card = cards.find((c) => c.id === cardId) ?? cards[0]
  const cents = parseLempiras(amount)
  const problems: string[] = []
  if (touched && cents === null) problems.push('Escribe cuánto quieres cargar, por ejemplo 150.')
  if (cents !== null && cents < 100) problems.push(`Lo mínimo es ${lempiras(100)}.`)
  if (cents !== null && wallet && cents > wallet.balance_cents) problems.push(`No te alcanza: tienes ${lempiras(wallet.balance_cents)}.`)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    setError(null)
    if (cents === null || problems.length > 0) return
    setBusy(true)
    try {
      const res = await api<GiftCardLoadResult>('/me/wallet/giftcard', { method: 'POST', json: { card_id: card.id, amount_cents: cents } })
      setResult(res)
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
        <AccountTitle title="Gift card cargada" back={BACK} />
        <section className="panel stack" aria-live="polite">
          <p className="notice notice-success" style={{ margin: 0 }}>
            Cargaste {lempiras(result.loaded_cents)} a tu gift card de {result.card.business.name}.
          </p>
          <dl className="acct-facts">
            <div>
              <dt>Saldo de la gift card</dt>
              <dd>{lempiras(result.card.balance_cents)}</dd>
            </div>
            <div>
              <dt>Tu saldo</dt>
              <dd>{lempiras(result.balance_cents)}</dd>
            </div>
          </dl>
          <Link className="btn btn-primary" to="/cuenta">
            Ir al inicio
          </Link>
        </section>
      </div>
    )
  }

  return (
    <div className="stack">
      <AccountTitle title="Cargar gift card" back={BACK}>
        {wallet && (
          <>
            Tu saldo: <b className="acct-num">{lempiras(wallet.balance_cents)}</b>
          </>
        )}
      </AccountTitle>
      <form className="panel stack" onSubmit={(e) => void submit(e)} noValidate>
        <label className="field">
          <span>Gift card</span>
          <select className="input" value={card.id} onChange={(e) => setCardId(e.target.value)}>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.business.name}: {lempiras(c.balance_cents)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Monto</span>
          <span className="input-prefix">
            <span>L</span>
            <input className="input" inputMode="decimal" autoComplete="off" placeholder="150.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </span>
        </label>
        <p className="small muted" style={{ margin: 0 }}>
          Sale de tu saldo y queda en la gift card para usarla en {card.business.name}. No se puede deshacer.
        </p>
        {problems.length > 0 && (
          <div className="notice notice-error" role="alert">
            {problems.map((p) => (
              <p key={p} style={{ margin: 0 }}>
                {p}
              </p>
            ))}
          </div>
        )}
        {error && (
          <p className="notice notice-error" style={{ margin: 0 }} role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary btn-big btn-block" disabled={busy}>
          {busy ? 'Cargando…' : cents !== null ? `Cargar ${lempiras(cents)}` : 'Cargar'}
        </button>
      </form>
    </div>
  )
}

export default function GiftCardLoad() {
  const { wallet, walletError, reloadWallet } = useAccount()
  const { data: cards, error, reload } = useApi<CardView[]>('/wallet')
  const gifts = cards?.filter((c) => c.program.type === 'giftcard') ?? []

  let body
  if (!wallet || !cards) {
    const message = walletError ?? (cards ? null : error)
    body = message ? <LoadError message={message} onRetry={() => void (wallet ? reload() : reloadWallet())} /> : <p className="muted">Cargando…</p>
  } else if (!walletRules(wallet).transfer) {
    body = (
      <section className="panel">
        <p style={{ margin: 0 }}>Aquí tu saldo es de cada negocio: la gift card se recarga en la caja de su negocio.</p>
      </section>
    )
  } else if (gifts.length === 0) {
    body = (
      <section className="panel">
        <p className="muted" style={{ margin: 0 }}>
          Todavía no tienes gift cards. <Link to="/cuenta/comercios">Busca un comercio</Link> que las tenga.
        </p>
      </section>
    )
  } else {
    return <LoadForm cards={gifts} />
  }
  return (
    <div className="stack">
      <AccountTitle title="Cargar gift card" back={BACK} />
      {body}
    </div>
  )
}
