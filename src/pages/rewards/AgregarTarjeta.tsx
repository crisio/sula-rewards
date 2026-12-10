// Agregar método de pago: los datos de la tarjeta y la dirección de cobro, como en el checkout de la pasarela. En el modo
// de prueba solo se aceptan las tarjetas de prueba (se llenan con un toque) y, al guardar, la tarjeta se «verifica» con
// el banco. De la tarjeta solo se guardan en este teléfono la marca, los últimos 4 dígitos y el nombre (paymentMethods).
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth'
import { BrandBadge, TEST_CARDS, brandOf, formatNumber, luhn } from '../../components/CardCheckout'
import { Icon, SubBar } from '../../components/RewardsApp'
import { OPERATOR } from '../../brand'
import { addMethod } from '../../lib/paymentMethods'

const COUNTRIES = ['Honduras', 'Guatemala', 'El Salvador', 'Nicaragua', 'Costa Rica', 'Panamá', 'República Dominicana']
const DEPARTAMENTOS = [
  'Atlántida', 'Choluteca', 'Colón', 'Comayagua', 'Copán', 'Cortés', 'El Paraíso', 'Francisco Morazán', 'Gracias a Dios',
  'Intibucá', 'Islas de la Bahía', 'La Paz', 'Lempira', 'Ocotepeque', 'Olancho', 'Santa Bárbara', 'Valle', 'Yoro',
]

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
  const [country, setCountry] = useState('')
  const [region, setRegion] = useState('')
  const [city, setCity] = useState('')
  const [address, setAddress] = useState('')
  const [makeDefault, setMakeDefault] = useState(true)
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
  else if (!country) problem = 'Elige el país.'
  else if (!region.trim()) problem = country === 'Honduras' ? 'Elige el departamento.' : 'Escribe el departamento o provincia.'
  else if (!city.trim()) problem = 'Escribe la ciudad.'
  else if (!address.trim()) problem = 'Escribe la dirección.'
  const complete = digits.length > 0 && name && exp && cvv && country && region && city && address

  const fillTest = (number: string) => {
    setDigits(number)
    setName(name || (user?.full_name ?? '').toUpperCase())
    setExp(`12/${String((now.getFullYear() + 3) % 100).padStart(2, '0')}`)
    setCvv(brandOf(number) === 'amex' ? '1234' : '123')
    if (!country) {
      setCountry('Honduras')
      setRegion('Francisco Morazán')
      setCity('Tegucigalpa')
      setAddress('Col. Palmira, Av. República de Chile')
    }
    setError(null)
  }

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
      {busy && (
        <div className="rx-overlay" role="status" aria-live="polite">
          <span className="rx-spinner" aria-hidden="true" />
          <strong>Verificando tu tarjeta</strong>
          <span>Con tu banco, a través de {OPERATOR}…</span>
        </div>
      )}
      <form className="rx-body rx-page rx-addcard" onSubmit={save} noValidate>
        <h1 className="rx-title">Agregar método de pago</h1>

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
              onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, amex ? 4 : 3))}
            />
          </Field>
        </div>
        <Field label="País">
          <span className="rx-select">
            <select
              className="rx-input"
              value={country}
              onChange={(e) => {
                setCountry(e.target.value)
                setRegion('')
              }}
            >
              <option value="">Selecciona el país</option>
              {COUNTRIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </span>
        </Field>
        <Field label="Departamento">
          {country === 'Honduras' || !country ? (
            <span className="rx-select">
              <select className="rx-input" value={region} onChange={(e) => setRegion(e.target.value)} disabled={!country}>
                <option value="">Selecciona el departamento</option>
                {DEPARTAMENTOS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </span>
          ) : (
            <input className="rx-input" placeholder="Departamento o provincia" value={region} onChange={(e) => setRegion(e.target.value.slice(0, 60))} />
          )}
        </Field>
        <Field label="Ciudad">
          <input className="rx-input" autoComplete="off" placeholder="Ciudad" value={city} onChange={(e) => setCity(e.target.value.slice(0, 60))} />
        </Field>
        <Field label="Dirección">
          <input className="rx-input" autoComplete="off" placeholder="Dirección" value={address} onChange={(e) => setAddress(e.target.value.slice(0, 120))} />
        </Field>
        <label className="rx-check-row">
          <input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} />
          <span>Definir como método de pago predeterminado</span>
        </label>
        <div className="rx-accept">
          <span>Aceptamos</span>
          <span className="rx-accept-logos">
            <BrandBadge brand="visa" />
            <BrandBadge brand="mastercard" />
            <BrandBadge brand="amex" />
          </span>
        </div>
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
