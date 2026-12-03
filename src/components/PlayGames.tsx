// «Juega y gana» en la tarjeta del cliente: la ruleta (gira con sus vueltas) y las rifas (sus boletos y si ganó).
import { useEffect, useId, useRef, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { formatDay, num } from '../lib/format'
import { useApi } from '../lib/useApi'
import type { PublicGame, SpinResult } from '../lib/types'
import { prefersReducedMotion, spinTo, Wheel } from './Wheel'

const SPIN_MS = 4000

function Roulette({ cardId, game, onSpins }: { cardId: string; game: PublicGame; onSpins: (spins: number) => void }) {
  const [rotation, setRotation] = useState(0)
  const [spinning, setSpinning] = useState(false)
  const [result, setResult] = useState<SpinResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const pending = useRef<SpinResult | null>(null)
  const fallback = useRef<number | undefined>(undefined)
  const spins = game.spins ?? 0

  useEffect(() => () => window.clearTimeout(fallback.current), [])

  // Se llama al terminar el giro (o enseguida si la persona pidió menos movimiento).
  function finish() {
    window.clearTimeout(fallback.current)
    const res = pending.current
    if (!res) return
    pending.current = null
    setSpinning(false)
    setResult(res)
    onSpins(res.spins)
  }

  async function spin() {
    setSpinning(true)
    setResult(null)
    setError(null)
    try {
      const res = await api<SpinResult>(`/public/cards/${encodeURIComponent(cardId)}/games/${game.id}/spin`, { method: 'POST' })
      pending.current = res
      if (prefersReducedMotion()) {
        setRotation(spinTo(rotation, res.index, game.prizes.length, 0))
        finish()
      } else {
        setRotation(spinTo(rotation, res.index, game.prizes.length))
        // Por si el navegador no avisa que terminó la animación (pestaña en segundo plano).
        fallback.current = window.setTimeout(finish, SPIN_MS + 400)
      }
    } catch (err) {
      setSpinning(false)
      setError((err as Error).message)
      if (err instanceof ApiError && err.status === 409) onSpins(0)
    }
  }

  const won = result && !result.prize.losing
  return (
    <div className="stack" style={{ gap: 12 }}>
      <h3 style={{ fontSize: 17 }}>{game.name}</h3>
      <Wheel slices={game.prizes.map((p) => ({ label: p.label, color: p.color }))} rotation={rotation} onSpinEnd={finish} />
      <div aria-live="polite" className="stack" style={{ gap: 8 }}>
        {spinning && <p className="sr-only">Girando…</p>}
        {result &&
          (won ? (
            <>
              <p className="notice notice-success center" style={{ margin: 0 }}>
                ¡Ganaste {result.prize.label}!{result.code && ' Muestra este código en caja:'}
              </p>
              {result.code && <p className="prize-code" style={{ margin: 0 }}>{result.code}</p>}
            </>
          ) : (
            <p className="notice center" style={{ margin: 0 }}>
              Sigue intentando. {spins > 0 ? 'Todavía tienes vueltas.' : 'Cada visita te da una vuelta.'}
            </p>
          ))}
      </div>
      {error && <p className="notice notice-error" style={{ margin: 0 }}>{error}</p>}
      {spins > 0 || spinning ? (
        <button className="btn btn-primary btn-big btn-block" disabled={spinning || spins === 0} onClick={spin}>
          {spinning ? 'Girando…' : `Girar (te ${spins === 1 ? 'queda 1' : `quedan ${num(spins)}`})`}
        </button>
      ) : (
        <p className="center muted" style={{ margin: 0 }}>
          Cada visita te da una vuelta.
        </p>
      )}
    </div>
  )
}

function Raffle({ game }: { game: PublicGame }) {
  const tickets = game.tickets ?? 0
  return (
    <div className="list-item" style={{ display: 'grid', gap: 4 }}>
      <span className="row spread">
        <strong>{game.name}</strong>
        <span className="badge badge-off">Rifa</span>
      </span>
      {game.prize && <span>Premio: {game.prize}</span>}
      <span className="small meta">
        {game.draw_on && game.winner === null && <span>Sorteo el {formatDay(game.draw_on)}</span>}
        <span>
          Tienes <b>{num(tickets)}</b> {tickets === 1 ? 'boleto' : 'boletos'}
        </span>
      </span>
      {game.winner === true && <span className="notice notice-success">¡Ganaste! Pasa a caja con tu tarjeta para recibir tu premio.</span>}
      {game.winner === false && <span className="small muted">Ya se hizo el sorteo. Esta vez no ganaste.</span>}
      {game.winner === null && <span className="small muted">Cada visita te da un boleto.</span>}
    </div>
  )
}

/**
 * Solo aparece si el negocio tiene juegos activos. `title` cambia el encabezado (en la billetera, el comercio); con
 * `onLoad` no se dice «Cargando…» (lo dice quien la usa) y se avisa si se muestra algo.
 */
export default function PlayGames({ cardId, title = 'Juega y gana', onLoad }: { cardId: string; title?: string; onLoad?: (shown: boolean) => void }) {
  const { data: games, error, setData } = useApi<PublicGame[]>(`/public/cards/${encodeURIComponent(cardId)}/games`)
  const headingId = useId()
  const loaded = Boolean(error) || games !== null
  const shown = Boolean(error) || (games?.length ?? 0) > 0
  useEffect(() => {
    if (loaded) onLoad?.(shown)
  }, [loaded, shown, onLoad])
  if (error) return <p className="small muted center" style={{ margin: 0 }}>No pudimos cargar los juegos: {error}</p>
  if (!games) return onLoad ? null : <p className="small muted center" style={{ margin: 0 }}>Cargando juegos…</p>
  if (games.length === 0) return null
  const setSpins = (id: string, spins: number) => setData((list) => list?.map((g) => (g.id === id ? { ...g, spins } : g)) ?? null)
  return (
    <section className="panel stack" aria-labelledby={headingId}>
      <div>
        <h2 id={headingId}>{title}</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Cada visita te da una vuelta de ruleta o un boleto de rifa.
        </p>
      </div>
      {games.map((g) => (g.type === 'ruleta' ? <Roulette key={g.id} cardId={cardId} game={g} onSpins={(s) => setSpins(g.id, s)} /> : <Raffle key={g.id} game={g} />))}
    </section>
  )
}
