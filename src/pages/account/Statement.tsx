// Estado de cuenta: los últimos movimientos de la billetera, en lempiras o en puntos.
import { useSearchParams } from 'react-router-dom'
import { AccountIcon, AccountTitle, LoadError, useAccount } from '../../components/AccountShell'
import { formatDateTime, lempiras, num } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import type { WalletMovement } from '../../lib/types'

export type View = 'lempiras' | 'puntos'

export function title(m: WalletMovement) {
  switch (m.kind) {
    case 'recarga':
      // La recarga en efectivo en caja trae su negocio.
      return m.business ? `Recarga en ${m.business.name}` : 'Recarga de saldo'
    case 'pago':
      return m.business ? `Pago en ${m.business.name}` : 'Pago en caja'
    case 'envio':
      return m.counterpart ? `Enviaste a ${m.counterpart}` : 'Envío de saldo'
    case 'recibido':
      return m.counterpart ? `Recibiste de ${m.counterpart}` : 'Saldo recibido'
    case 'giftcard':
      return m.business ? `Gift card de ${m.business.name}` : 'Carga a gift card'
  }
}

/** +L 500.00 o −L 120.00 (con el signo de menos de verdad). */
export const signedLempiras = (cents: number) => `${cents < 0 ? '−' : '+'}${lempiras(Math.abs(cents))}`
export const signedPoints = (points: number) => `${points < 0 ? '−' : '+'}${num(Math.abs(points))} ${Math.abs(points) === 1 ? 'punto' : 'puntos'}`

export function MovementRow({ m, view }: { m: WalletMovement; view: View }) {
  const value = view === 'lempiras' ? m.cents : m.points
  return (
    <li className="list-item acct-row">
      <span className={`acct-move-icon acct-move-${m.kind}`}>
        <AccountIcon name={m.kind} size={18} />
      </span>
      <span className="acct-row-text">
        <strong>{title(m)}</strong>
        <span className="small muted meta">
          <span>{formatDateTime(m.created_at)}</span>
          {m.note && <span>{m.note}</span>}
        </span>
      </span>
      <span className="acct-move-end">
        <span className={`acct-move-amount${value > 0 ? ' acct-plus' : ''}`}>{view === 'lempiras' ? signedLempiras(value) : signedPoints(value)}</span>
        {/* En lempiras, los puntos que ganó con ese movimiento van debajo */}
        {view === 'lempiras' && m.points !== 0 && <span className="small muted acct-num">{signedPoints(m.points)}</span>}
      </span>
    </li>
  )
}

export default function Statement() {
  const [params, setParams] = useSearchParams()
  const view: View = params.get('ver') === 'puntos' ? 'puntos' : 'lempiras'
  const { wallet } = useAccount()
  const { data: movements, error, loading, reload } = useApi<WalletMovement[]>(`/me/wallet/movements?type=${view}`)
  // Al cambiar de pestaña, useApi deja la lista anterior mientras llega la nueva: no se mezclan.
  const shown = loading || error ? null : movements

  return (
    <div className="stack">
      <AccountTitle title="Estado de cuenta" />
      <div className="seg acct-seg" role="group" aria-label="Ver movimientos en">
        {(['lempiras', 'puntos'] as View[]).map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setParams(v === 'puntos' ? { ver: 'puntos' } : {}, { replace: true })}>
            {v === 'lempiras' ? 'Lempiras' : 'Puntos'}
          </button>
        ))}
      </div>

      <section className="panel stack" aria-label={view === 'lempiras' ? 'Movimientos en lempiras' : 'Movimientos de puntos'}>
        {wallet && (
          <div className="acct-figure">
            <span className="acct-label">{view === 'lempiras' ? 'Saldo' : 'Puntos disponibles'}</span>
            <strong className="acct-points">{view === 'lempiras' ? lempiras(wallet.balance_cents) : num(wallet.points)}</strong>
            {view === 'puntos' && (
              <span className="small muted">
                Nivel {wallet.level.name} con <span className="acct-num">{num(wallet.lifetime_points)}</span> ganados en total
              </span>
            )}
          </div>
        )}
        {loading && <p className="muted" style={{ margin: 0 }}>Cargando movimientos…</p>}
        {!loading && error && <LoadError message={error} onRetry={() => void reload()} />}
        {shown?.length === 0 && (
          <p className="muted" style={{ margin: 0 }}>
            {view === 'lempiras'
              ? 'Todavía no tienes movimientos. Recarga tu saldo para empezar.'
              : 'Todavía no has ganado puntos. Ganas 1 por cada L 10 que recargas o pagas con tu saldo.'}
          </p>
        )}
        {shown && shown.length > 0 && (
          <ul className="list">
            {shown.map((m) => (
              <MovementRow key={m.id} m={m} view={view} />
            ))}
          </ul>
        )}
        {shown && shown.length >= 50 && <p className="small muted" style={{ margin: 0 }}>Son tus últimos 50 movimientos.</p>}
      </section>
    </div>
  )
}
