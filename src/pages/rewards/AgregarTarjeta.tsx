// Agregar método de pago: solo lo del plástico (número, nombre, vencimiento y CVV), a mano o escaneando la tarjeta con la
// cámara (CardScanner). En el modo
// de prueba solo se aceptan las tarjetas de prueba (se llenan con un toque) y, al guardar, la tarjeta se «verifica» con
// el banco. De la tarjeta solo se guardan en este teléfono la marca, los últimos 4 dígitos y el nombre (paymentMethods).
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth'
import { BrandBadge, CardPreview, TEST_CARDS, brandOf, formatNumber } from '../../components/CardCheckout'
import CardScanner, { type ScannedCard } from '../../components/CardScanner'
import { loadCardOcr } from '../../lib/cardOcr'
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
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)
  useEffect(() => () => void (alive.current = false), [])
  // El lector de la cámara se empieza a bajar aquí, para que al tocar «Escanear tarjeta» ya esté listo.
  useEffect(() => {
    const t = window.setTimeout(() => void loadCardOcr().catch(() => undefined), 600)
    return () => window.clearTimeout(t)
  }, [])

  const brand = brandOf(digits)
  const amex = brand === 'amex'
  const now = new Date()
  const numberRef = useRef<HTMLInputElement>(null)

  // Demostración: cualquier tarjeta sirve y siempre sale aprobada. Solo hace falta el número (13 a 19 dígitos).
  const complete = digits.length >= 13
  const cardBrand = brand ?? 'otra'

  const fillTest = (number: string) => {
    setDigits(number)
    setName(name || (user?.full_name ?? '').toUpperCase())
    setExp(`12/${String((now.getFullYear() + 3) % 100).padStart(2, '0')}`)
    setCvv(brandOf(number) === 'amex' ? '1234' : '123')
    setScanned(false)
  }

  // Lo que leyó la cámara: el número y, si se pudo, el vencimiento. El nombre y el CVV los completa la persona.
  const onScan = useCallback(
    (card: ScannedCard) => {
      setDigits(card.number)
      if (card.exp) setExp(card.exp)
      if (!name) setName((user?.full_name ?? '').toUpperCase())
      setScanned(true)
      setScanning(false)
    },
    [name, user],
  )

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    // Sin número todavía: no hay error, solo se lleva al campo del número.
    if (!complete) {
      numberRef.current?.focus()
      return
    }
    setBusy(true)
    // La pasarela verifica la tarjeta con el banco (en la demo, un momento de espera y siempre aprobada)
    await new Promise((r) => setTimeout(r, 1300))
    if (!alive.current) return
    setBusy(false)
    const holder = name.trim() || (user?.full_name ?? '').toUpperCase()
    const method = addMethod({ brand: cardBrand, last4: digits.slice(-4), name: holder, verify: false }, makeDefault)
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
            <strong>Tarjetas de ejemplo</strong>
            <span>Es una demostración: cualquier tarjeta funciona. Toca para llenar una de ejemplo.</span>
          </summary>
          <div>
            {TEST_CARDS.filter((t) => t.outcome === 'ok').map((t) => (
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
        {/* Con autoComplete de tarjeta el teléfono ofrece su propio lector (en iPhone, «Escanear tarjeta» sobre el
            teclado). Lo que se escriba o se escanee se queda en el teléfono: a la API solo va la marca y los últimos 4. */}
        <Field label="Número de tarjeta">
          <span className="rx-input-wrap">
            <input
              ref={numberRef}
              className="rx-input rx-num"
              inputMode="numeric"
              autoComplete="cc-number"
              placeholder="0000 0000 0000 0000"
              value={formatNumber(digits)}
              onChange={(e) => {
                const d = e.target.value.replace(/\D/g, '')
                setDigits(d.slice(0, brandOf(d) === 'amex' ? 15 : 19))
              }}
            />
            {digits.length >= 4 && <BrandBadge brand={cardBrand} />}
          </span>
        </Field>
        <Field label="Nombre">
          <input className="rx-input" autoComplete="cc-name" autoCapitalize="characters" placeholder="Como sale en la tarjeta" value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} />
        </Field>
        <div className="rx-pair">
          <Field label="Vencimiento" half>
            <input
              className="rx-input rx-num"
              inputMode="numeric"
              autoComplete="cc-exp"
              placeholder="MM/AA"
              value={exp}
              onChange={(e) => {
                // El autollenado del teléfono puede traer el año completo (03/2029).
                const all = e.target.value.replace(/\D/g, '')
                const d = (all.length === 6 ? all.slice(0, 2) + all.slice(4) : all).slice(0, 4)
                setExp(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d)
              }}
            />
          </Field>
          <Field label="CVV" half>
            <input
              className="rx-input rx-num"
              inputMode="numeric"
              type="password"
              autoComplete="cc-csc"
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
          Demostración de {OPERATOR}: no se cobra nada y tu tarjeta no se guarda. El número y el CVV no salen de tu teléfono.
        </p>
        <div className="rx-sticky">
          <button className={`rx-pill rx-pill-solid rx-pill-block${complete ? "" : " rx-pill-pending"}`} disabled={busy}>
            Guardar cambios
          </button>
        </div>
      </form>
    </>
  )
}
