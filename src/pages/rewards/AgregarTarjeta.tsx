// Agregar método de pago: solo lo del plástico (número, nombre, vencimiento y CVV), a mano o escaneando la tarjeta con la
// cámara (CardScanner). En el modo
// de prueba solo se aceptan las tarjetas de prueba (se llenan con un toque) y, al guardar, la tarjeta se «verifica» con
// el banco. De la tarjeta solo se guardan en este teléfono la marca, los últimos 4 dígitos y el nombre (paymentMethods).
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth'
import { BrandBadge, CardPreview, TEST_CARDS, brandOf, formatNumber, luhn } from '../../components/CardCheckout'
import CardScanner, { type ScannedCard } from '../../components/CardScanner'
import { Icon, ProcessedBy, SubBar } from '../../components/RewardsApp'
import { OPERATOR } from '../../brand'
import { addMethod } from '../../lib/paymentMethods'

function Field({ label, children, half }: { label: string; children: React.ReactNode; half?: boolean }) {
  return (
    <label className={`rx-field${half ? ' rx-field-half' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  )
}

export default function AgregarTarjeta() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [digits, setDigits] = useState('')
  const [name, setName] = useState('')
  const [exp, setExp] = useState('')
  const [cvv, setCvv] = useState('')
  const [makeDefault, setMakeDefault] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [scanned, setScanned] = useState(false)
  const [cvvFocus, setCvvFocus] = useState(false)
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)
  useEffect(() => () => void (alive.current = false), [])

  const brand = brandOf(digits)
  const amex = brand === 'amex'
  const test = TEST_CARDS.find((t) => t.number === digits)
  const [mm, yy] = exp.split('/').map(Number)
  const now = new Date()
  const expired = !mm || !yy || mm > 12 || 2000 + yy < now.getFullYear() || (2000 + yy === now.getFullYear() && mm < now.getMonth() + 1)

  let problem: string | null = null
  if (!brand) problem = 'Aceptamos Visa, Mastercard y American Express.'
  else if (digits.length !== (amex ? 15 : 16) || !luhn(digits)) problem = 'Revisa el número de la tarjeta.'
  else if (!test) problem = `Estás en el modo de prueba de ${OPERATOR}: usa una de las tarjetas de prueba.`
  else if (!name.trim()) problem = 'Escribe el nombre como sale en la tarjeta.'
  else if (exp.length !== 5 || expired) problem = 'Revisa la fecha de vencimiento (MM/AA).'
  else if (cvv.length !== (amex ? 4 : 3)) problem = `El CVV son los ${amex ? 4 : 3} dígitos ${amex ? 'del frente' : 'de atrás'}.`
  const complete = digits.length > 0 && name && exp && cvv

  const fillTest = (number: string) => {
    setDigits(number)
    setName(name || (user?.full_name ?? '').toUpperCase())
    setExp(`12/${String((now.getFullYear() + 3) % 100).padStart(2, '0')}`)
    setCvv(brandOf(number) === 'amex' ? '1234' : '123')
    setScanned(false)
    setError(null)
  }

  // Lo que leyó la cámara: el número y, si se pudo, el vencimiento. El nombre y el CVV los completa la persona.
  const onScan = useCallback(
    (card: ScannedCard) => {
      setDigits(card.number)
      if (card.exp) setExp(card.exp)
      if (!name) setName((user?.full_name ?? '').toUpperCase())
      setScanned(true)
      setScanning(false)
      setError(null)
    },
    [name, user],
  )

  async function save(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (problem || !brand || busy) return
    setError(null)
    setBusy(true)
    // La pasarela verifica la tarjeta con el banco (en la demo, un momento de espera)
    await new Promise((r) => setTimeout(r, 1300))
    if (!alive.current) return
    setBusy(false)
    if (test?.outcome === 'rechazada') {
      setError('Tu banco no aprobó esta tarjeta. Prueba con otra.')
      return
    }
    const method = addMethod({ brand, last4: digits.slice(-4), name: name.trim(), verify: test?.outcome === '3ds' }, makeDefault)
    navigate('/cuenta/recargar', { replace: true, state: { added: method.id } })
  }

  return (
    <>
      <SubBar />
      {scanning && <CardScanner onResult={onScan} onClose={() => setScanning(false)} />}
      {busy && (
        <div className="rx-overlay" role="status" aria-live="polite">
          <span className="rx-spinner" aria-hidden="true" />
          <strong>Verificando tu tarjeta</strong>
          <span>Con tu banco, a través de {OPERATOR}…</span>
          <ProcessedBy compact />
        </div>
      )}
      <form className="rx-body rx-page rx-addcard" onSubmit={save} noValidate>
        <h1 className="rx-title">Agregar método de pago</h1>
        <ProcessedBy />

        <details className="rx-testcards">
          <summary>
            <strong>Modo de prueba</strong>
            <span>Toca para usar una tarjeta de prueba. No se cobra nada.</span>
          </summary>
          <div>
            {TEST_CARDS.map((t) => (
              <button key={t.number} type="button" onClick={() => fillTest(t.number)}>
                <BrandBadge brand={brandOf(t.number)} />
                <span>
                  {t.label}
                  <span className="rx-muted rx-num">{formatNumber(t.number)}</span>
                </span>
              </button>
            ))}
          </div>
        </details>

        <CardPreview digits={digits} name={name} exp={exp} cvv={cvv} flipped={cvvFocus} />
        <button type="button" className="rx-pill rx-pill-outline rx-pill-block rx-scan-btn" onClick={() => setScanning(true)}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 12h10M7 9h3m4 0h3M7 15h6" />
          </svg>
          Escanear tarjeta
        </button>
        {scanned && (
          <p className="rx-hint" role="status">
            Leímos tu tarjeta. Revisa los datos y escribe el CVV{exp ? '' : ' y el vencimiento'}.
          </p>
        )}
        <p className="rx-or">o escribe los datos</p>
        {/* autoComplete apagado: en la demo no queremos que el navegador ponga una tarjeta real */}
        <Field label="Número de tarjeta">
          <span className="rx-input-wrap">
            <input
              className="rx-input rx-num"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0000 0000 0000 0000"
              value={formatNumber(digits)}
              onChange={(e) => {
                const d = e.target.value.replace(/\D/g, '')
                setDigits(d.slice(0, brandOf(d) === 'amex' ? 15 : 16))
              }}
            />
            {brand && <BrandBadge brand={brand} />}
          </span>
        </Field>
        <Field label="Nombre">
          <input className="rx-input" autoComplete="off" autoCapitalize="characters" placeholder="Como sale en la tarjeta" value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} />
        </Field>
        <div className="rx-pair">
          <Field label="Vencimiento" half>
            <input
              className="rx-input rx-num"
              inputMode="numeric"
              autoComplete="off"
              placeholder="MM/AA"
              value={exp}
              onChange={(e) => {
                const d = e.target.value.replace(/\D/g, '').slice(0, 4)
                setExp(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d)
              }}
            />
          </Field>
          <Field label="CVV" half>
            <input
              className="rx-input rx-num"
              inputMode="numeric"
              type="password"
              autoComplete="off"
              placeholder={amex ? '0000' : '000'}
              value={cvv}
              onFocus={() => setCvvFocus(true)}
              onBlur={() => setCvvFocus(false)}
              onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, amex ? 4 : 3))}
            />
          </Field>
        </div>
        <label className="rx-check-row">
          <input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} />
          <span>Definir como método de pago predeterminado</span>
        </label>
        <p className="rx-secure">
          <Icon name="candado" size={16} stroke={2} />
          Pago seguro procesado por {OPERATOR}. No guardamos el número de tu tarjeta ni su CVV.
        </p>
        {touched && problem && (
          <p className="rx-error" role="alert">
            {problem}
          </p>
        )}
        {error && (
          <p className="rx-error" role="alert">
            {error}
          </p>
        )}
        <div className="rx-sticky">
          <button className="rx-pill rx-pill-solid rx-pill-block" disabled={!complete || busy}>
            Guardar cambios
          </button>
        </div>
      </form>
    </>
  )
}
