// Ruleta y rifas del negocio (panel del comercio). Cada visita a una tarjeta le da al cliente 1 vuelta de ruleta o
// 1 boleto de rifa; el cliente juega desde su tarjeta (/tarjeta/:id) y canjea el premio en caja.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api } from '../lib/api'
import { appUrl, formatDay, formatPhone, num, todayInHonduras, whatsappUrl } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { Business, CardRow, DrawResult, Game, GameType, GameWinner, Program } from '../lib/types'
import { prefersReducedMotion, Wheel } from './Wheel'

const COLORS = ['#f48020', '#0177ba', '#16a34a', '#4f3fe0', '#db2777', '#262626', '#eab308', '#9ca3af']

interface PrizeDraft {
  label: string
  weight: string
  color: string
  losing: boolean
}

const DEFAULT_PRIZES: PrizeDraft[] = [
  { label: 'Premio mayor', weight: '1', color: COLORS[0], losing: false },
  { label: '10 % de descuento', weight: '3', color: COLORS[1], losing: false },
  { label: 'Sigue intentando', weight: '6', color: COLORS[7], losing: true },
]

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Nombres de clientes del negocio, solo para la animación del sorteo (el ganador lo elige la API). */
async function customerNames(businessId: string) {
  const programs = await api<Program[]>(`/businesses/${businessId}/programs`)
  const lists = await Promise.all(programs.map((p) => api<CardRow[]>(`/programs/${p.id}/cards`).catch(() => [] as CardRow[])))
  return [...new Set(lists.flat().map((c) => c.customer_name))]
}

function NewGame({ business, onCreated }: { business: Business; onCreated: (g: Game) => void }) {
  const [type, setType] = useState<GameType>('ruleta')
  const [name, setName] = useState('')
  const [prizes, setPrizes] = useState<PrizeDraft[]>(DEFAULT_PRIZES)
  const [prize, setPrize] = useState('')
  const [drawOn, setDrawOn] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const weights = prizes.map((p) => Math.max(0, Math.floor(Number(p.weight) || 0)))
  const total = weights.reduce((s, w) => s + w, 0)
  const valid =
    name.trim().length >= 3 &&
    (type === 'rifa' ? prize.trim().length >= 2 : prizes.length >= 2 && prizes.every((p, i) => p.label.trim() && weights[i] > 0) && prizes.some((p) => !p.losing))

  const update = (i: number, patch: Partial<PrizeDraft>) => setPrizes((list) => list.map((p, j) => (j === i ? { ...p, ...patch } : p)))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const json =
        type === 'ruleta'
          ? { type, name: name.trim(), prizes: prizes.map((p, i) => ({ label: p.label.trim(), weight: weights[i], color: p.color, losing: p.losing })) }
          : { type, name: name.trim(), prize: prize.trim(), draw_on: drawOn || undefined }
      onCreated(await api<Game>(`/businesses/${business.id}/games`, { method: 'POST', json }))
      setName('')
      setPrize('')
      setDrawOn('')
      setPrizes(DEFAULT_PRIZES)
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  return (
    <form className="stack" style={{ gap: 12 }} onSubmit={submit}>
      <div className="seg" role="group" aria-label="Tipo de juego" style={{ justifySelf: 'start' }}>
        <button type="button" aria-pressed={type === 'ruleta'} onClick={() => setType('ruleta')}>
          Ruleta
        </button>
        <button type="button" aria-pressed={type === 'rifa'} onClick={() => setType('rifa')}>
          Rifa
        </button>
      </div>
      <label className="field">
        <span>Nombre</span>
        <input
          className="input"
          required
          minLength={3}
          maxLength={50}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={type === 'ruleta' ? 'Ruleta de diciembre' : 'Rifa de Navidad'}
        />
      </label>

      {type === 'ruleta' ? (
        <>
          <fieldset className="stack" style={{ gap: 10, border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
              Premios (de 2 a 10). El peso decide qué tan seguido sale cada uno.
            </legend>
            {prizes.map((p, i) => (
              <div key={i} className="prize-row">
                <input className="input" aria-label={`Premio ${i + 1}`} maxLength={40} value={p.label} onChange={(e) => update(i, { label: e.target.value })} placeholder="Café gratis" />
                <label className="check">
                  Peso
                  <input
                    className="input"
                    style={{ width: 64 }}
                    aria-label={`Peso del premio ${i + 1}`}
                    inputMode="numeric"
                    value={p.weight}
                    onChange={(e) => update(i, { weight: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                    title={total ? `Sale ${Math.round((weights[i] / total) * 100)} % de las veces` : undefined}
                  />
                </label>
                <input type="color" aria-label={`Color del premio ${i + 1}`} value={p.color} onChange={(e) => update(i, { color: e.target.value })} />
                <label className="check">
                  <input type="checkbox" checked={p.losing} onChange={(e) => update(i, { losing: e.target.checked })} />
                  Perdedor
                </label>
                <button type="button" className="btn btn-ghost" style={{ minHeight: 40, padding: '6px 12px' }} aria-label={`Quitar premio ${i + 1}`} disabled={prizes.length <= 2} onClick={() => setPrizes((list) => list.filter((_, j) => j !== i))}>
                  ×
                </button>
              </div>
            ))}
            {prizes.length < 10 && (
              <button
                type="button"
                className="btn btn-ghost"
                style={{ justifySelf: 'start' }}
                onClick={() => setPrizes((list) => [...list, { label: '', weight: '1', color: COLORS[list.length % COLORS.length], losing: false }])}
              >
                + Agregar premio
              </button>
            )}
            <span className="small muted">
              {total > 0 && prizes.map((p, i) => `${p.label.trim() || `Premio ${i + 1}`} ${Math.round((weights[i] / total) * 100)} %`).join(' · ')}
              {!prizes.some((p) => !p.losing) && ' Al menos un premio tiene que ganar.'}
            </span>
          </fieldset>
          <div style={{ maxWidth: 220, width: '100%', justifySelf: 'center' }}>
            <Wheel slices={prizes.map((p, i) => ({ label: p.label.trim() || `Premio ${i + 1}`, color: p.color }))} label="Vista previa de la ruleta" />
          </div>
        </>
      ) : (
        <>
          <label className="field">
            <span>Premio</span>
            <input className="input" required maxLength={80} value={prize} onChange={(e) => setPrize(e.target.value)} placeholder="Canasta navideña" />
          </label>
          <label className="field">
            <span>Fecha del sorteo (opcional)</span>
            <input className="input" type="date" min={todayInHonduras()} value={drawOn} onChange={(e) => setDrawOn(e.target.value)} />
          </label>
        </>
      )}
      {error && <p className="notice notice-error">{error}</p>}
      <button className="btn btn-primary" disabled={busy || !valid}>
        {busy ? 'Creando…' : type === 'ruleta' ? 'Crear ruleta' : 'Crear rifa'}
      </button>
    </form>
  )
}

function WinnerCard({ game, business, winner, tickets, showName = true }: { game: Game; business: Business; winner: GameWinner; tickets?: number; showName?: boolean }) {
  const first = winner.customer_name.split(' ')[0]
  const message = `¡Hola ${first}! Ganaste la rifa «${game.name}» de ${business.name}${game.prize ? `: ${game.prize}` : ''}. Pasa a recogerlo con tu tarjeta: ${appUrl(`tarjeta/${winner.card_id}`)}`
  return (
    <div className="row spread" style={{ gap: 8, justifyContent: showName ? undefined : 'center' }}>
      <span>
        {showName && <strong>Ganó {winner.customer_name}</strong>}
        <span className="small muted" style={{ display: 'block' }}>
          {formatPhone(winner.phone)}
          {tickets ? ` · ${num(tickets)} ${tickets === 1 ? 'boleto' : 'boletos'}` : ''}
        </span>
      </span>
      <a className="btn btn-primary" href={whatsappUrl(winner.phone, message)} target="_blank" rel="noreferrer">
        Avisarle por WhatsApp
      </a>
    </div>
  )
}

/** «Hacer el sorteo»: nombres pasando unos segundos y el ganador que eligió la API. */
function RaffleDraw({ game, business, onDrawn }: { game: Game; business: Business; onDrawn: (res: DrawResult) => void }) {
  const [phase, setPhase] = useState<'idle' | 'rolling' | 'done'>('idle')
  const [shown, setShown] = useState('')
  const [result, setResult] = useState<DrawResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const stopped = useRef(false)

  useEffect(() => () => window.clearInterval(timer.current), [])

  async function start() {
    if (!window.confirm(`¿Hacer el sorteo de «${game.name}»? Solo se puede hacer una vez.`)) return
    const reduced = prefersReducedMotion()
    stopped.current = false
    setPhase('rolling')
    setShown('')
    setError(null)
    void customerNames(business.id)
      .catch(() => [] as string[])
      .then((names) => {
        if (stopped.current || reduced || names.length === 0) return
        let i = Math.floor(Math.random() * names.length)
        timer.current = window.setInterval(() => setShown(names[i++ % names.length]), 70)
      })
    try {
      const [res] = await Promise.all([api<DrawResult>(`/games/${game.id}/draw`, { method: 'POST' }), wait(reduced ? 0 : 2600)])
      stopped.current = true
      window.clearInterval(timer.current)
      setShown(res.winner.customer_name)
      setResult(res)
      setPhase('done')
      onDrawn(res)
    } catch (err) {
      stopped.current = true
      window.clearInterval(timer.current)
      setError((err as Error).message)
      setPhase('idle')
    }
  }

  if (phase === 'idle') {
    return (
      <div className="stack" style={{ gap: 8 }}>
        <button className="btn btn-primary" style={{ justifySelf: 'start' }} disabled={game.stats.tickets === 0} onClick={start}>
          Hacer el sorteo
        </button>
        {game.stats.tickets === 0 && <span className="small muted">Todavía no hay boletos: cada visita le da uno al cliente.</span>}
        {error && <p className="notice notice-error" style={{ margin: 0 }}>{error}</p>}
      </div>
    )
  }
  return (
    <div className="draw-box" aria-live="polite">
      <span className="small muted">{phase === 'rolling' ? 'Sorteando…' : `¡Tenemos ganador! Entre ${num(result!.total_tickets)} boletos de ${num(result!.participants)} clientes:`}</span>
      <span className="draw-name" aria-hidden={phase === 'rolling'}>
        {shown || '· · ·'}
      </span>
      {phase === 'done' && result && <WinnerCard game={game} business={business} winner={result.winner} tickets={result.winner.tickets} showName={false} />}
    </div>
  )
}

function GameItem({ game, business, working, onToggle, onRemove, onDrawn }: { game: Game; business: Business; working: boolean; onToggle: () => void; onRemove: () => void; onDrawn: (res: DrawResult) => void }) {
  const active = Boolean(game.active)
  const totalWeight = game.prizes.reduce((s, p) => s + p.weight, 0)
  const [justDrawn, setJustDrawn] = useState(false)
  return (
    <li className="list-item" style={{ display: 'grid', gap: 10 }}>
      <div className="row spread" style={{ alignItems: 'flex-start' }}>
        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          <span className="row" style={{ gap: 6 }}>
            <span className="badge badge-off">{game.type === 'ruleta' ? 'Ruleta' : 'Rifa'}</span>
            {!active && <span className="badge badge-danger">Pausada</span>}
          </span>
          <strong style={{ fontSize: 17 }}>{game.name}</strong>
        </span>
        <span className="row" style={{ gap: 8 }}>
          {!game.drawn_at && (
            <button className="btn btn-ghost" disabled={working} onClick={onToggle}>
              {active ? 'Pausar' : 'Reactivar'}
            </button>
          )}
          <button className="btn btn-ghost" style={{ color: 'var(--danger)' }} disabled={working} onClick={onRemove}>
            Borrar
          </button>
        </span>
      </div>

      {game.type === 'ruleta' ? (
        <>
          <span className="row small" style={{ gap: '4px 12px' }}>
            {[...game.prizes]
              .sort((a, b) => a.position - b.position)
              .map((p) => (
                <span key={p.id} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <span className="dot" style={{ background: p.color }} aria-hidden="true" />
                  {p.label}
                  <span className="muted">{totalWeight ? `${Math.round((p.weight / totalWeight) * 100)} %` : ''}</span>
                </span>
              ))}
          </span>
          <span className="small">
            <b>{num(game.stats.plays)}</b> {game.stats.plays === 1 ? 'vuelta jugada' : 'vueltas jugadas'} · <b>{num(game.stats.prizes_given)}</b> premios dados ·{' '}
            <b>{num(game.stats.redeemed)}</b> canjeados
          </span>
        </>
      ) : (
        <>
          <span className="small">
            Premio: <b>{game.prize}</b>
            {game.draw_on && ` · sorteo el ${formatDay(game.draw_on)}`}
          </span>
          <span className="small">
            <b>{num(game.stats.tickets)}</b> {game.stats.tickets === 1 ? 'boleto' : 'boletos'} · <b>{num(game.stats.participants)}</b>{' '}
            {game.stats.participants === 1 ? 'participante' : 'participantes'}
          </span>
          {game.winner && !justDrawn ? (
            <WinnerCard game={game} business={business} winner={game.winner} />
          ) : (
            <RaffleDraw
              game={game}
              business={business}
              onDrawn={(res) => {
                setJustDrawn(true)
                onDrawn(res)
              }}
            />
          )}
        </>
      )}
    </li>
  )
}

/** Juegos del negocio: lista con sus números, crear ruleta o rifa, pausar, borrar y sortear. */
export default function Games({ business }: { business: Business }) {
  const { data: games, error, setData, reload } = useApi<Game[]>(`/businesses/${business.id}/games`)
  const [creating, setCreating] = useState(false)
  const [working, setWorking] = useState<string | null>(null)
  const [listError, setListError] = useState<string | null>(null)

  async function work(id: string, run: () => Promise<void>) {
    setWorking(id)
    setListError(null)
    try {
      await run()
    } catch (err) {
      setListError((err as Error).message)
    }
    setWorking(null)
  }

  const toggle = (g: Game) =>
    work(g.id, async () => {
      const active = !g.active
      const next = await api<Partial<Game> | null>(`/games/${g.id}`, { method: 'PATCH', json: { active } })
      setData((list) => list?.map((x) => (x.id === g.id ? { ...x, ...(next && 'id' in next ? next : {}), active } : x)) ?? null)
    })

  const remove = (g: Game) => {
    if (!window.confirm(`¿Borrar «${g.name}»? Los clientes ya no lo verán en su tarjeta.`)) return
    void work(g.id, async () => {
      await api(`/games/${g.id}`, { method: 'DELETE' })
      setData((list) => list?.filter((x) => x.id !== g.id) ?? null)
    })
  }

  return (
    <div className="panel stack">
      <div className="row spread">
        <div style={{ flex: '1 1 240px' }}>
          <h2>Ruleta y rifas</h2>
          <p className="muted" style={{ margin: 0 }}>
            Cada visita le da al cliente una vuelta de ruleta o un boleto de rifa. Juega desde su tarjeta y canjea en caja.
          </p>
        </div>
        {!creating && (
          <button className="btn btn-primary" onClick={() => setCreating(true)}>
            + Nuevo juego
          </button>
        )}
      </div>
      {creating && (
        <div className="stack" style={{ gap: 8, paddingBottom: 8, borderBottom: '1px solid var(--line)' }}>
          <NewGame
            business={business}
            onCreated={(g) => {
              setData((list) => [g, ...(list ?? [])])
              setCreating(false)
            }}
          />
          <button className="link-btn small" style={{ justifySelf: 'start' }} onClick={() => setCreating(false)}>
            Cancelar
          </button>
        </div>
      )}
      {error && (
        <div className="notice notice-error row spread">
          <span>{error}</span>
          <button className="btn btn-ghost" onClick={() => void reload()}>
            Reintentar
          </button>
        </div>
      )}
      {listError && <p className="notice notice-error">{listError}</p>}
      {!games && !error && <p className="muted" style={{ margin: 0 }}>Cargando juegos…</p>}
      {games?.length === 0 && !creating && (
        <p className="muted" style={{ margin: 0 }}>
          Todavía no tienes juegos. Una ruleta con un premio mayor y varios «Sigue intentando» hace que tus clientes vuelvan por otra vuelta.
        </p>
      )}
      {games && games.length > 0 && (
        <ul className="list">
          {games.map((g) => (
            <GameItem
              key={g.id}
              game={g}
              business={business}
              working={working === g.id}
              onToggle={() => void toggle(g)}
              onRemove={() => remove(g)}
              onDrawn={(res) =>
                setData(
                  (list) =>
                    list?.map((x) =>
                      x.id === g.id
                        ? { ...x, drawn_at: new Date().toISOString(), winner: { card_id: res.winner.card_id, customer_name: res.winner.customer_name, phone: res.winner.phone } }
                        : x,
                    ) ?? null,
                )
              }
            />
          ))}
        </ul>
      )}
    </div>
  )
}
