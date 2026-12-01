import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import PanelBar from '../components/PanelBar'
import CardDesigner, { draftOf, type DesignDraft } from '../components/CardDesigner'
import WalletCard from '../components/WalletCard'
import { TypeIcon } from '../components/Icons'
import { api } from '../lib/api'
import { formatPhone, lempiras, parseLempiras, TYPE_LABEL } from '../lib/format'
import { useApi } from '../lib/useApi'
import { cardDesign } from '../lib/cardDesign'
import type { Business, CardRow, ProgramDetail } from '../lib/types'

function rules(p: ProgramDetail) {
  switch (p.type) {
    case 'sellos':
      return `${p.stamps_goal} sellos = ${p.reward}`
    case 'puntos':
      return `${p.points_per_100} puntos por cada L 100; ${p.reward_points?.toLocaleString('en-US')} puntos = ${p.reward}`
    case 'cashback':
      return `${(p.cashback_bp ?? 0) / 100}% de cada compra regresa como saldo`
    case 'giftcard':
      return 'Saldo de regalo que se cobra en caja'
  }
}

function NewCustomer({ program }: { program: ProgramDetail }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isGift = program.type === 'giftcard'

  async function submit(e: FormEvent) {
    e.preventDefault()
    const initialCents = isGift ? parseLempiras(amount) : null
    if (isGift && !initialCents) return setError('Escribe el saldo de la gift card')
    setBusy(true)
    setError(null)
    try {
      const card = await api<{ id: string }>(`/programs/${program.id}/cards`, {
        method: 'POST',
        json: { customer_name: name, phone, ...(initialCents && { initial_cents: initialCents }) },
      })
      navigate(`/panel/tarjetas/${card.id}?nueva=1`)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form className="panel stack" onSubmit={submit}>
      <h2>{isGift ? 'Vender gift card' : 'Nuevo cliente'}</h2>
      <label className="field">
        <span>Nombre</span>
        <input className="input" required maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} placeholder="Gabriela Mejía" />
      </label>
      <label className="field">
        <span>Celular</span>
        <div className="input-prefix">
          <span>+504</span>
          <input className="input" required inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9876-5432" />
        </div>
      </label>
      {isGift && (
        <label className="field">
          <span>Saldo</span>
          <div className="input-prefix">
            <span>L</span>
            <input className="input" required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="500.00" />
          </div>
        </label>
      )}
      {error && <p className="notice notice-error">{error}</p>}
      <button className="btn btn-primary" disabled={busy}>
        {busy ? 'Creando…' : 'Crear tarjeta'}
      </button>
    </form>
  )
}

/** Un ejemplo de cómo se ve la tarjeta de un cliente (para la vista previa del diseño). */
export function sampleCard(program: Pick<ProgramDetail, 'type' | 'stamps_goal' | 'reward_points' | 'cashback_bp'>) {
  const goal = program.stamps_goal ?? 8
  switch (program.type) {
    case 'sellos':
      return { headline: { label: 'SELLOS', value: '' }, stamps: Math.max(1, Math.floor(goal / 3)), points: undefined }
    case 'puntos':
      return { headline: { label: 'PUNTOS', value: Math.round((program.reward_points ?? 100) * 0.4).toLocaleString('en-US') }, stamps: 0, points: Math.round((program.reward_points ?? 100) * 0.4) }
    case 'cashback':
      return { headline: { label: `CASHBACK ${(program.cashback_bp ?? 500) / 100}%`, value: 'L 45.00' }, stamps: 0, points: undefined }
    case 'giftcard':
      return { headline: { label: 'GIFT CARD', value: 'L 500.00' }, stamps: 0, points: undefined }
  }
}

/** Convierte la imagen elegida en PNG (sin recortar, máximo 1200 pixeles por lado) para el logo horizontal. */
async function wordmarkPng(file: File) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const fit = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * fit))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * fit))
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No pudimos leer la imagen'))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** El diseño de la tarjeta: vista previa en vivo, el editor y el logo horizontal del negocio. */
function DesignPanel({ program, onSaved }: { program: ProgramDetail; onSaved: (next: ProgramDetail) => void }) {
  const [draft, setDraft] = useState<DesignDraft>(() => draftOf(program))
  const [business, setBusiness] = useState<Business>(program.business)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(program))
  const sample = sampleCard(program)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const next = await api<ProgramDetail>(`/programs/${program.id}`, { method: 'PATCH', json: draft })
      onSaved({ ...program, ...next, business, stats: program.stats })
      setSaved(true)
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  async function wordmark(run: () => Promise<Business>) {
    setBusy(true)
    setError(null)
    try {
      setBusiness(await run())
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  return (
    <div className="panel stack" data-tour="diseno">
      <h2>Diseño de la tarjeta</h2>
      <p className="small muted" style={{ margin: 0 }}>
        Así la ven tus clientes en la web, en la app y en Apple Wallet o Google Wallet. Los cambios llegan a las tarjetas que ya tienen.
      </p>
      <WalletCard
        type={program.type}
        color={draft.color}
        businessName={business.name}
        headline={sample.headline}
        stamps={sample.stamps}
        stampsGoal={program.stamps_goal}
        points={sample.points}
        rewardPoints={program.reward_points}
        customerName="Gabriela Mejía"
        reward={program.reward}
        logoUrl={business.logo_url}
        wordmarkUrl={business.wordmark_url}
        design={cardDesign(draft)}
      />
      <CardDesigner
        type={program.type}
        value={draft}
        onChange={(next) => {
          setDraft(next)
          setSaved(false)
        }}
      />
      <div className="field">
        <span>Logo horizontal (opcional)</span>
        <div className="row">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => fileInput.current?.click()}>
            {business.wordmark_url ? 'Cambiar logo horizontal' : 'Subir logo horizontal'}
          </button>
          {business.wordmark_url && (
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => wordmark(() => api<Business>(`/businesses/${business.id}/wordmark`, { method: 'DELETE' }))}>
              Quitar
            </button>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/svg+xml,image/webp"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) {
                void wordmark(async () =>
                  api<Business>(`/businesses/${business.id}/wordmark`, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: await wordmarkPng(file) }),
                )
              }
            }}
          />
        </div>
        <span className="small muted">Tu logo con letras (más ancho que alto), en PNG o SVG con fondo transparente. Va arriba a la izquierda, como en las tarjetas de las marcas grandes.</span>
      </div>
      {error && <p className="notice notice-error">{error}</p>}
      <button type="button" className="btn btn-primary" disabled={busy || !dirty} onClick={save}>
        {busy ? 'Guardando…' : saved && !dirty ? 'Guardado' : 'Guardar diseño'}
      </button>
    </div>
  )
}

function Customers({ programId }: { programId: string }) {
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  // Busca 300 ms después de dejar de escribir.
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])
  const { data: cards, error } = useApi<CardRow[]>(`/programs/${programId}/cards${query ? `?q=${encodeURIComponent(query)}` : ''}`)

  return (
    <div className="panel stack">
      <h2>Clientes</h2>
      <input className="input" type="search" aria-label="Buscar cliente" placeholder="Buscar por nombre, celular o código" value={q} onChange={(e) => setQ(e.target.value)} />
      {error && <p className="notice notice-error">{error}</p>}
      {cards && cards.length === 0 && <p className="muted">{query ? 'Nadie con esa búsqueda.' : 'Todavía no hay clientes.'}</p>}
      {cards && cards.length > 0 && (
        <ul className="list">
          {cards.map((card) => (
            <li key={card.id}>
              <Link className="list-item" to={`/panel/tarjetas/${card.id}`}>
                <span>
                  <strong>{card.customer_name}</strong>
                  <span className="small muted">
                    <span className="meta">
                      <span>{formatPhone(card.phone)}</span>
                      <span>{card.code}</span>
                    </span>
                  </span>
                </span>
                <span style={{ textAlign: 'right' }}>
                  <strong>{card.headline.value}</strong>
                  {card.rewards > 0 && <span className="badge">🎁 {card.rewards}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function ProgramPage() {
  const { id } = useParams()
  const { data: program, error, setData } = useApi<ProgramDetail>(`/programs/${id}`)
  const [toggling, setToggling] = useState(false)

  async function toggleActive() {
    if (!program) return
    setToggling(true)
    try {
      const next = await api<ProgramDetail>(`/programs/${program.id}`, { method: 'PATCH', json: { active: !program.active } })
      setData({ ...program, active: next.active })
    } catch {
      // se queda como estaba
    }
    setToggling(false)
  }

  return (
    <main className="page narrow wide">
      <PanelBar back="/panel" title="Panel" />
      {error && <p className="notice notice-error">{error}</p>}
      {program && (
        // En computadora y tablet: el programa y sus clientes a la izquierda; el diseño de la tarjeta a la derecha
        <div className="split-cols">
          <div className="stack split-main">
            <div className="panel stack" style={{ gap: 12 }}>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <span className="wcard-icon" style={{ background: program.color, color: cardDesign(program).textColor, width: 44, height: 44 }}>
                  <TypeIcon type={program.type} size={24} />
                </span>
                <div>
                  <h1 style={{ fontSize: 24 }}>{program.name}</h1>
                  <span className="small muted">
                    {TYPE_LABEL[program.type]} en {program.business.name}
                  </span>
                </div>
              </div>
              <p style={{ margin: 0 }}>{rules(program)}</p>
              <div className="row" style={{ gap: 24 }}>
                <span className="stat">
                  <b>{program.stats.cards}</b>
                  <span className="small muted">clientes</span>
                </span>
                {program.type === 'sellos' && (
                  <span className="stat">
                    <b>{program.stats.rewards_pending}</b>
                    <span className="small muted">premios por canjear</span>
                  </span>
                )}
                {(program.type === 'cashback' || program.type === 'giftcard') && (
                  <span className="stat">
                    <b>{lempiras(program.stats.balance_cents)}</b>
                    <span className="small muted">saldo de clientes</span>
                  </span>
                )}
              </div>
              <div className="row spread">
                <span className="small muted">{program.active ? 'Activo' : 'Pausado: no acepta clientes ni movimientos'}</span>
                <button className="btn btn-ghost" disabled={toggling} onClick={toggleActive}>
                  {program.active ? 'Pausar' : 'Reactivar'}
                </button>
              </div>
            </div>
            {!!program.active && <NewCustomer program={program} />}
            <Customers programId={program.id} />
          </div>
          <div className="stack split-side">
            <DesignPanel program={program} onSaved={setData} />
          </div>
        </div>
      )}
    </main>
  )
}
