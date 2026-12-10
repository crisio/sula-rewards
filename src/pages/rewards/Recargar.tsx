// Recargar: el saldo, «¿Cuánto quieres recargar hoy?» y el método de pago (las tarjetas guardadas en este teléfono o
// «Agregar método de pago»). Es el modo de prueba de la pasarela de ClinPays: a la API llegan solo la marca y los últimos
// 4 dígitos (POST /me/wallet/topup con method «tarjeta»). Donde el dinero es real (`topup` = `caja`) no se muestra:
// queda la recarga en caja de siempre.
import { useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { LoadError, useAccount, walletRules } from '../../components/AccountShell'
import { BRAND_NAME, BrandBadge, OTP, type PaidCard } from '../../components/CardCheckout'
import { CoinL, EmptyArt, Icon, ProcessedBy, SubBar } from '../../components/RewardsApp'
import { OPERATOR } from '../../brand'
import { api } from '../../lib/api'
import { lempiras, num, parseLempiras } from '../../lib/format'
import { readMethods, removeMethod, type PaymentMethod } from '../../lib/paymentMethods'
import type { TopUpResult } from '../../lib/types'
import TopUp from '../account/TopUp'

// Las reglas de la API: de L 200 a L 2,000 por vez y un saldo de hasta L 20,000.
const MIN_CENTS = 20_000
const MAX_CENTS = 200_000
const MAX_BALANCE_CENTS = 2_000_000

type Stage = 'form' | 'procesando' | 'verificar'
type Done = TopUpResult & { amount: number; card: PaidCard; auth: string }

function Processing({ text }: { text: string }) {
  return (
    <div className="rx-overlay" role="status" aria-live="polite">
      <span className="rx-spinner" aria-hidden="true" />
      <strong>Procesando tu pago</strong>
      <span>{text}</span>
      <ProcessedBy compact />
    </div>
  )
}

function Receipt({ done }: { done: Done }) {
  return (
    <>
      <SubBar back="/cuenta" />
      <div className="rx-body rx-page rx-receipt" aria-live="polite">
        <span className="rx-check" aria-hidden="true">
          <Icon name="ok" size={44} stroke={2.6} />
        </span>
        <h1 className="rx-title rx-title-bold">¡Recarga exitosa!</h1>
        <strong className="rx-receipt-amount rx-num">{lempiras(done.amount)}</strong>
        <ProcessedBy compact />
        <dl className="rx-facts">
          <div>
            <dt>Pagaste con</dt>
            <dd>
              {BRAND_NAME[done.card.brand]} •••• {done.card.last4}
            </dd>
          </div>
          <div>
            <dt>Autorización</dt>
            <dd className="rx-num">{done.auth}</dd>
          </div>
          <div>
            <dt>Lempiras disponibles</dt>
            <dd className="rx-num">{lempiras(done.balance_cents)}</dd>
          </div>
          <div>
            <dt>Puntos ganados</dt>
            <dd className="rx-num">+{num(done.points_earned)}</dd>
          </div>
        </dl>
        <Link className="rx-pill rx-pill-solid rx-pill-block" to="/cuenta">
          Listo
        </Link>
      </div>
    </>
  )
}

function CardTopUp() {
  const { wallet, setWallet, reloadWallet } = useAccount()
  const navigate = useNavigate()
  const added = (useLocation().state as { added?: string } | null)?.added
  const [methods, setMethods] = useState<PaymentMethod[]>(readMethods)
  const [selected, setSelected] = useState<string | null>(() => added ?? readMethods().find((m) => m.isDefault)?.id ?? null)
  const [amount, setAmount] = useState('200')
  const [stage, setStage] = useState<Stage>('form')
  const [otp, setOtp] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  // Si falta algo, «Recargar» no se apaga: lleva a lo que falta (el monto o «Agregar método de pago»).
  const [hint, setHint] = useState(false)
  const amountRef = useRef<HTMLInputElement>(null)
  const methodsRef = useRef<HTMLHeadingElement>(null)

  const method = methods.find((m) => m.id === selected) ?? null
  const cents = amount.trim() ? parseLempiras(amount) : null
  let problem: string | null = null
  if (cents === null) problem = amount.trim() ? 'Escribe el monto en lempiras, por ejemplo 500.' : null
  else if (cents < MIN_CENTS || cents > MAX_CENTS) problem = 'El monto va de 200 a 2,000 lempiras.'
  else if (wallet && wallet.balance_cents + cents > MAX_BALANCE_CENTS)
    problem = `Tu saldo puede llegar hasta ${lempiras(MAX_BALANCE_CENTS)}: hoy puedes recargar hasta ${lempiras(Math.max(0, MAX_BALANCE_CENTS - wallet.balance_cents))}.`
  const ready = cents !== null && !problem && method !== null

  async function charge(card: PaidCard) {
    try {
      const res = await api<TopUpResult>('/me/wallet/topup', { method: 'POST', json: { amount_cents: cents, method: 'tarjeta', card } })
      // El número de autorización del recibo (en la demo lo pone la app; en la real, la pasarela)
      const auth = String(100000 + Math.floor(Math.random() * 900000))
      setWallet((w) => (w ? { ...w, balance_cents: res.balance_cents, points: res.points, lifetime_points: w.lifetime_points + res.points_earned } : w))
      void reloadWallet()
      setDone({ ...res, amount: cents!, card, auth })
    } catch (err) {
      setError((err as Error).message)
      setStage('form')
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready || !method) {
      if (cents === null || problem) {
        amountRef.current?.focus()
        amountRef.current?.select()
        return
      }
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      methodsRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
      setHint(true)
      window.setTimeout(() => setHint(false), 2400)
      return
    }
    setError(null)
    setStage('procesando')
    // La pasarela autoriza con el banco (en la demo, un momento de espera)
    await new Promise((r) => setTimeout(r, 1600))
    if (method.verify) {
      setOtp('')
      setStage('verificar')
      return
    }
    await charge({ brand: method.brand, last4: method.last4 })
  }

  async function verify(e: FormEvent) {
    e.preventDefault()
    if (otp !== OTP || !method) {
      setError('Ese código no es. En la demo es 123456.')
      return
    }
    setError(null)
    setStage('procesando')
    await new Promise((r) => setTimeout(r, 900))
    await charge({ brand: method.brand, last4: method.last4 })
  }

  if (done) return <Receipt done={done} />

  if (stage === 'verificar' && method) {
    return (
      <>
        <SubBar close={false} />
        <form className="rx-body rx-page rx-verify" onSubmit={verify}>
          <ProcessedBy compact />
          <BrandBadge brand={method.brand} />
          <h1 className="rx-title rx-title-bold">Verificación de tu banco</h1>
          <p className="rx-lead">
            Te mandamos un código por mensaje al celular de tu tarjeta terminada en {method.last4} para aprobar el pago de{' '}
            {cents !== null ? lempiras(cents) : ''}. En la demo, el código es <b>123456</b>.
          </p>
          <input
            className="rx-input rx-otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="Código"
            maxLength={6}
            placeholder="000000"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            autoFocus
          />
          {error && (
            <p className="rx-error" role="alert">
              {error}
            </p>
          )}
          <button className="rx-pill rx-pill-solid rx-pill-block" disabled={otp.length !== 6}>
            Aprobar pago
          </button>
          <button
            type="button"
            className="rx-link"
            onClick={() => {
              setError(null)
              setStage('form')
            }}
          >
            Cancelar
          </button>
        </form>
      </>
    )
  }

  return (
    <>
      <SubBar back="/cuenta" />
      {stage === 'procesando' && <Processing text={`Autorizando con tu banco a través de ${OPERATOR}…`} />}
      <div className="rx-topup-head">
        <CoinL size={52} />
        <span>Lempiras disponibles</span>
        <strong className="rx-num">{wallet ? lempiras(wallet.balance_cents) : '…'}</strong>
      </div>
      <form className="rx-band" onSubmit={submit} noValidate>
        <label htmlFor="monto">¿Cuánto quieres recargar hoy?</label>
        <input
          id="monto"
          ref={amountRef}
          className="rx-amount rx-num"
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          aria-invalid={Boolean(problem) || undefined}
          aria-describedby="monto-ayuda"
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, '').slice(0, 8))}
        />
        <span id="monto-ayuda" className="rx-band-help">
          {problem ?? (cents !== null ? `Ingresa un monto entre 200 y 2,000 lempiras. Ganas ${num(Math.floor(cents / 1000))} puntos.` : 'Ingresa un monto entre 200 y 2,000 lempiras')}
        </span>
        <button className={`rx-pill rx-pill-band${ready ? '' : ' rx-pill-pending'}`} aria-describedby="monto-ayuda">
          <Icon name="recargar" size={28} stroke={1.7} />
          Recargar
        </button>
        {!method && cents !== null && !problem && <span className="rx-band-help">Agrega un método de pago para recargar.</span>}
      </form>
      <div className="rx-body rx-page">
        {error && (
          <p className="rx-error" role="alert">
            {error}
          </p>
        )}
        <h2 className="rx-h2 rx-anchor" ref={methodsRef} id="metodo-pago">
          Método de pago
        </h2>
        {hint && (
          <p className="rx-hint" role="status">
            Para recargar, agrega tu tarjeta aquí abajo{methods.length > 0 ? ' o elige una de tus tarjetas' : ''}.
          </p>
        )}
        {methods.length === 0 ? (
          <EmptyArt icon="tarjeta" title="Sin tarjeta" text="Por favor agrega un método de pago a tu cuenta" />
        ) : (
          <div className="rx-methods" role="radiogroup" aria-label="Con qué tarjeta pagas">
            {methods.map((m) => (
              <label key={m.id} className={`rx-method${m.id === selected ? ' on' : ''}`}>
                <input type="radio" name="metodo" checked={m.id === selected} onChange={() => setSelected(m.id)} />
                <BrandBadge brand={m.brand} />
                <span>
                  <strong>
                    {BRAND_NAME[m.brand]} •••• {m.last4}
                  </strong>
                  <span className="rx-muted">{m.isDefault ? 'Predeterminada' : m.name}</span>
                </span>
                <button
                  type="button"
                  className="rx-link"
                  onClick={(e) => {
                    e.preventDefault()
                    const list = removeMethod(m.id)
                    setMethods(list)
                    if (selected === m.id) setSelected(list.find((x) => x.isDefault)?.id ?? null)
                  }}
                >
                  Quitar
                </button>
              </label>
            ))}
          </div>
        )}
        <button type="button" className={`rx-pill rx-pill-outline rx-pill-block${hint ? ' rx-pulse' : ''}`} onClick={() => navigate('/cuenta/recargar/tarjeta')}>
          <Icon name="mas" size={26} stroke={1.6} />
          Agregar método de pago
        </button>
        <ProcessedBy />
        <p className="rx-secure">
          <Icon name="candado" size={16} stroke={2} />
          Modo de prueba de {OPERATOR}: no se cobra nada. Guardamos solo la marca y los últimos 4 dígitos de tu tarjeta.
        </p>
      </div>
    </>
  )
}

export default function Recargar() {
  const { wallet, walletError, reloadWallet } = useAccount()
  // Hasta saber cómo se recarga en esta marca no se muestra nada: el pago de prueba no puede salir donde el dinero es real.
  if (!wallet) {
    return (
      <>
        <SubBar back="/cuenta" />
        <div className="rx-body rx-page">{walletError ? <LoadError message={walletError} onRetry={() => void reloadWallet()} /> : <p className="rx-muted">Cargando…</p>}</div>
      </>
    )
  }
  if (walletRules(wallet).topup === 'caja') {
    return (
      <>
        <SubBar back="/cuenta" />
        <div className="rx-body rx-page">
          <TopUp />
        </div>
      </>
    )
  }
  return <CardTopUp />
}
