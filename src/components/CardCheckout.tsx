// El checkout de tarjeta de la recarga (ClinPays: su negocio es procesar pagos). Hoy es el modo de prueba de la pasarela:
// solo acepta las tarjetas de prueba, el número completo y el CVV nunca salen del teléfono y a la API solo llegan la marca
// y los últimos 4 dígitos (POST /me/wallet/topup con method «tarjeta»). En la versión real, estos campos los pone la
// pasarela de ClinPays (campos seguros o su checkout) y aquí solo llega su aprobación: nosotros nunca vemos la tarjeta.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { OPERATOR } from '../brand'
import { lempiras } from '../lib/format'

export type CardBrand = 'visa' | 'mastercard' | 'amex' | 'otra'
export interface PaidCard {
  brand: CardBrand
  last4: string
}

export const BRAND_NAME: Record<CardBrand, string> = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', otra: 'Tarjeta' }

/** Las tarjetas de prueba de la pasarela y lo que hace cada una. */
export const TEST_CARDS: { number: string; label: string; outcome: 'ok' | 'rechazada' | '3ds' }[] = [
  { number: '4242424242424242', label: 'Visa aprobada', outcome: 'ok' },
  { number: '5555555555554444', label: 'Mastercard aprobada', outcome: 'ok' },
  { number: '378282246310005', label: 'American Express aprobada', outcome: 'ok' },
  { number: '4000000000003220', label: 'Visa con verificación del banco', outcome: '3ds' },
  { number: '4000000000000002', label: 'Visa rechazada', outcome: 'rechazada' },
]
/** El código que pide la verificación del banco en la demo. */
export const OTP = '123456'

const SAVED_KEY = 'tarjeta-guardada'

export function brandOf(digits: string): CardBrand | null {
  if (/^4/.test(digits)) return 'visa'
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'mastercard'
  if (/^3[47]/.test(digits)) return 'amex'
  return null
}

/** Luhn: el dígito de control de toda tarjeta. */
export function luhn(digits: string) {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return digits.length >= 13 && sum % 10 === 0
}

/** 4242 4242 4242 4242, o 3782 822463 10005 en American Express. */
export function formatNumber(digits: string) {
  if (brandOf(digits) === 'amex') return [digits.slice(0, 4), digits.slice(4, 10), digits.slice(10, 15)].filter(Boolean).join(' ')
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ')
}

function readSaved(): (PaidCard & { name: string }) | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null')
    return raw && /^\d{4}$/.test(raw.last4) && raw.brand in BRAND_NAME ? raw : null
  } catch {
    return null
  }
}

function writeSaved(card: (PaidCard & { name: string }) | null) {
  try {
    if (card) localStorage.setItem(SAVED_KEY, JSON.stringify(card))
    else localStorage.removeItem(SAVED_KEY)
  } catch {
    // Sin almacenamiento: no se recuerda, no pasa nada.
  }
}

export function BrandBadge({ brand }: { brand: CardBrand | null }) {
  if (brand === 'visa') return <span className="cc-brand cc-brand-visa">VISA</span>
  if (brand === 'mastercard')
    return (
      <span className="cc-brand cc-brand-mc" aria-label="Mastercard">
        <i />
        <i />
      </span>
    )
  if (brand === 'amex') return <span className="cc-brand cc-brand-amex">AMEX</span>
  if (brand === 'otra') return <span className="cc-brand cc-brand-otra">TARJETA</span>
  return <span className="cc-brand cc-brand-none" aria-hidden="true" />
}

/** La tarjeta dibujada, que se llena mientras escribe y se voltea en el CVV. */
export function CardPreview({ digits, name, exp, cvv, flipped }: { digits: string; name: string; exp: string; cvv: string; flipped: boolean }) {
  const brand = brandOf(digits)
  const amex = brand === 'amex'
  const size = amex ? 15 : Math.max(16, digits.length)
  const shown = formatNumber((digits + '•'.repeat(size)).slice(0, size).replace(/[^\d•]/g, ''))
  return (
    <div className={`cc-card${flipped ? ' cc-flipped' : ''} cc-${brand ?? 'none'}`} aria-hidden="true">
      <div className="cc-face cc-front">
        <div className="cc-row">
          <span className="cc-chip" />
          <BrandBadge brand={brand} />
        </div>
        <span className="cc-number">{shown}</span>
        <div className="cc-row cc-bottom">
          <span>
            <small>Nombre</small>
            {name.trim().toUpperCase() || 'TU NOMBRE'}
          </span>
          <span>
            <small>Vence</small>
            {exp || 'MM/AA'}
          </span>
        </div>
      </div>
      <div className="cc-face cc-back">
        <span className="cc-stripe" />
        <span className="cc-cvv">{cvv.replace(/./g, '•') || 'CVV'}</span>
      </div>
    </div>
  )
}

type Stage = 'form' | 'procesando' | 'verificar'

export default function CardCheckout({
  cents,
  disabled,
  onPay,
}: {
  cents: number | null
  disabled: boolean
  /** Hace la recarga en la API (solo con la marca y los últimos 4); si falla, lanza el error. */
  onPay: (card: PaidCard) => Promise<void>
}) {
  const [saved, setSaved] = useState(readSaved)
  const [useSaved, setUseSaved] = useState(() => readSaved() !== null)
  const [digits, setDigits] = useState('')
  const [name, setName] = useState('')
  const [exp, setExp] = useState('')
  const [cvv, setCvv] = useState('')
  const [cvvFocus, setCvvFocus] = useState(false)
  const [remember, setRemember] = useState(true)
  const [touched, setTouched] = useState(false)
  const [stage, setStage] = useState<Stage>('form')
  const [otp, setOtp] = useState('')
  const [error, setError] = useState<string | null>(null)
  const pending = useRef<{ card: PaidCard; name: string } | null>(null)
  const alive = useRef(true)
  useEffect(() => () => void (alive.current = false), [])

  const brand = brandOf(digits)
  const amex = brand === 'amex'
  const test = TEST_CARDS.find((t) => t.number === digits)

  // Lo que le falta a la tarjeta escrita
  let problem: string | null = null
  if (!useSaved) {
    const [mm, yy] = exp.split('/').map(Number)
    const now = new Date()
    const expired = !mm || !yy || mm > 12 || 2000 + yy < now.getFullYear() || (2000 + yy === now.getFullYear() && mm < now.getMonth() + 1)
    if (!brand) problem = 'Aceptamos Visa, Mastercard y American Express.'
    else if (digits.length !== (amex ? 15 : 16) || !luhn(digits)) problem = 'Revisa el número de la tarjeta.'
    else if (!test) problem = `Estás en el modo de prueba de ${OPERATOR}: usa una de las tarjetas de prueba.`
    else if (!name.trim()) problem = 'Escribe el nombre como sale en la tarjeta.'
    else if (exp.length !== 5 || expired) problem = 'Revisa la fecha de vencimiento (MM/AA).'
    else if (cvv.length !== (amex ? 4 : 3)) problem = `El CVV son los ${amex ? 4 : 3} dígitos ${amex ? 'del frente' : 'de atrás'}.`
  }

  const fillTest = (number: string) => {
    setUseSaved(false)
    setDigits(number)
    setName(name || 'Andrea Paz')
    setExp(`12/${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`)
    setCvv(brandOf(number) === 'amex' ? '1234' : '123')
    setError(null)
  }

  async function charge(card: PaidCard, holder: string) {
    try {
      await onPay(card)
      if (remember) {
        const keep = { ...card, name: holder }
        writeSaved(keep)
        if (alive.current) setSaved(keep)
      }
    } catch (err) {
      if (!alive.current) return
      setError((err as Error).message)
      setStage('form')
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (cents === null || disabled || problem) return
    setError(null)
    setStage('procesando')
    // La pasarela autoriza con el banco (en la demo, un momento de espera)
    await new Promise((r) => setTimeout(r, 1600))
    if (!alive.current) return
    if (useSaved && saved) return charge({ brand: saved.brand, last4: saved.last4 }, saved.name)
    const card: PaidCard = { brand: brand!, last4: digits.slice(-4) }
    if (test?.outcome === 'rechazada') {
      setError('Tu banco no aprobó el pago. Prueba con otra tarjeta.')
      setStage('form')
      return
    }
    if (test?.outcome === '3ds') {
      pending.current = { card, name }
      setOtp('')
      setStage('verificar')
      return
    }
    await charge(card, name)
  }

  async function verify(e: FormEvent) {
    e.preventDefault()
    if (otp !== OTP || !pending.current) {
      setError('Ese código no es. En la demo es 123456.')
      return
    }
    setError(null)
    setStage('procesando')
    await new Promise((r) => setTimeout(r, 900))
    if (alive.current && pending.current) await charge(pending.current.card, pending.current.name)
  }

  if (stage === 'procesando') {
    return (
      <div className="cc-processing" role="status" aria-live="polite">
        <span className="cc-spinner" aria-hidden="true" />
        <strong>Procesando tu pago</strong>
        <span className="small muted">Autorizando con tu banco a través de {OPERATOR}…</span>
      </div>
    )
  }

  if (stage === 'verificar') {
    return (
      <form className="cc-verify stack" onSubmit={verify}>
        <div className="cc-verify-head">
          <BrandBadge brand={pending.current?.card.brand ?? null} />
          <strong>Verificación de tu banco</strong>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          Te mandamos un código por mensaje al celular de tu tarjeta terminada en {pending.current?.card.last4} para aprobar el
          pago de {cents !== null ? lempiras(cents) : ''}. En la demo, el código es <b>123456</b>.
        </p>
        <label className="field">
          <span>Código</span>
          <input
            className="input cc-otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            autoFocus
          />
        </label>
        {error && <p className="notice notice-error" style={{ margin: 0 }} role="alert">{error}</p>}
        <button className="btn btn-primary btn-big btn-block" disabled={otp.length !== 6}>
          Aprobar pago
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-block"
          onClick={() => {
            setError(null)
            setStage('form')
          }}
        >
          Cancelar
        </button>
      </form>
    )
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <div className="cc-test">
        <strong>Modo de prueba</strong>
        <span className="small">
          No se cobra nada y la tarjeta no sale de tu teléfono. Toca una tarjeta de prueba para llenarla:
        </span>
        <div className="cc-test-list">
          {TEST_CARDS.map((t) => (
            <button key={t.number} type="button" onClick={() => fillTest(t.number)}>
              <BrandBadge brand={brandOf(t.number)} />
              <span>
                {t.label}
                <span className="cc-test-num">{formatNumber(t.number)}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {saved && (
        <div className="cc-methods" role="radiogroup" aria-label="Con qué tarjeta pagas">
          <label className="acct-method">
            <input type="radio" name="tarjeta" checked={useSaved} onChange={() => setUseSaved(true)} />
            <span>
              <strong>
                {BRAND_NAME[saved.brand]} terminada en {saved.last4}
              </strong>
              <span className="small muted">Tu tarjeta guardada</span>
            </span>
            <button
              type="button"
              className="link-btn small"
              onClick={(e) => {
                e.preventDefault()
                writeSaved(null)
                setSaved(null)
                setUseSaved(false)
              }}
            >
              Quitar
            </button>
          </label>
          <label className="acct-method">
            <input type="radio" name="tarjeta" checked={!useSaved} onChange={() => setUseSaved(false)} />
            <span>
              <strong>Otra tarjeta</strong>
            </span>
          </label>
        </div>
      )}

      {!useSaved && (
        <>
          <CardPreview digits={digits} name={name} exp={exp} cvv={cvv} flipped={cvvFocus} />
          {/* autoComplete apagado: en la demo no queremos que el navegador ponga una tarjeta real */}
          <label className="field">
            <span>Número de tarjeta</span>
            <span className="cc-input">
              <input
                className="input"
                inputMode="numeric"
                autoComplete="off"
                placeholder="1234 5678 9012 3456"
                value={formatNumber(digits)}
                onChange={(e) => setDigits(e.target.value.replace(/\D/g, '').slice(0, brandOf(e.target.value.replace(/\D/g, '')) === 'amex' ? 15 : 16))}
              />
              <BrandBadge brand={brand} />
            </span>
          </label>
          <label className="field">
            <span>Nombre en la tarjeta</span>
            <input className="input" autoComplete="off" autoCapitalize="characters" placeholder="Como sale en la tarjeta" value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} />
          </label>
          <div className="cc-pair">
            <label className="field">
              <span>Vence</span>
              <input
                className="input"
                inputMode="numeric"
                autoComplete="off"
                placeholder="MM/AA"
                value={exp}
                onChange={(e) => {
                  const d = e.target.value.replace(/\D/g, '').slice(0, 4)
                  setExp(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d)
                }}
              />
            </label>
            <label className="field">
              <span>CVV</span>
              <input
                className="input"
                inputMode="numeric"
                autoComplete="off"
                placeholder={amex ? '4 dígitos' : '3 dígitos'}
                value={cvv}
                onFocus={() => setCvvFocus(true)}
                onBlur={() => setCvvFocus(false)}
                onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, amex ? 4 : 3))}
              />
            </label>
          </div>
          <label className="cc-remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span className="small">Guardar esta tarjeta para mis próximas recargas</span>
          </label>
        </>
      )}

      {touched && problem && <p className="notice notice-error" style={{ margin: 0 }}>{problem}</p>}
      {error && <p className="notice notice-error" style={{ margin: 0 }} role="alert">{error}</p>}
      <button className="btn btn-primary btn-big btn-block" disabled={disabled || cents === null}>
        {cents !== null && !disabled ? `Pagar ${lempiras(cents)}` : 'Pagar'}
      </button>
      <p className="cc-secure small muted">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        Pago seguro procesado por {OPERATOR}. No guardamos el número de tu tarjeta ni su CVV.
      </p>
    </form>
  )
}
