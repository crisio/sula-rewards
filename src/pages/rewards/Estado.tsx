// Estado de cuenta: las pestañas Puntos y Lempiras, lo acumulado y los movimientos.
import { useSearchParams } from 'react-router-dom'
import { LoadError, useAccount } from '../../components/AccountShell'
import { CoinL, CoinPoints, EmptyArt, SubBar } from '../../components/RewardsApp'
import { lempiras, num } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import type { WalletMovement } from '../../lib/types'
import { MovementRow, type View } from '../account/Statement'

export default function Estado() {
  const [params, setParams] = useSearchParams()
  const view: View = params.get('ver') === 'puntos' ? 'puntos' : 'lempiras'
  const { wallet } = useAccount()
  const { data: movements, error, loading, reload } = useApi<WalletMovement[]>(`/me/wallet/movements?type=${view}`)
  const shown = loading || error ? null : movements

  return (
    <>
      <SubBar />
      <div className="rx-body rx-page">
        <h1 className="rx-title">Estado de cuenta</h1>
        <div className="rx-tabs" role="group" aria-label="Ver movimientos en">
          {(['puntos', 'lempiras'] as View[]).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setParams({ ver: v }, { replace: true })}>
              {v === 'lempiras' ? 'Lempiras' : 'Puntos'}
            </button>
          ))}
        </div>
        <div className="rx-total">
          <span className="rx-total-icon">{view === 'puntos' ? <CoinPoints size={64} /> : <CoinL size={64} />}</span>
          <span>
            <span>{view === 'puntos' ? 'Puntos acumulados' : 'Lempiras disponibles'}</span>
            <strong className="rx-num">{wallet ? (view === 'puntos' ? num(wallet.points) : lempiras(wallet.balance_cents)) : '…'}</strong>
          </span>
        </div>
        <h2 className="rx-h2">Movimientos</h2>
        {loading && <p className="rx-muted">Cargando movimientos…</p>}
        {!loading && error && <LoadError message={error} onRetry={() => void reload()} />}
        {shown?.length === 0 && <EmptyArt icon="estado" title="No hay información" text="No tienes ningún movimiento para mostrar" />}
        {shown && shown.length > 0 && (
          <ul className="list rx-moves">
            {shown.map((m) => (
              <MovementRow key={m.id} m={m} view={view} />
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
