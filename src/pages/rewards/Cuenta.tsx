// Cuenta: la estrella del nivel con el avance, «Recargar», el saldo en lempiras y los puntos, cada uno con su botón.
import { Link } from 'react-router-dom'
import { useAccount, walletRules } from '../../components/AccountShell'
import { CoinL, CoinPoints, Icon, LevelStar, TopBar } from '../../components/RewardsApp'
import { lempiras, num } from '../../lib/format'

export default function Cuenta() {
  const { wallet, walletError, reloadWallet } = useAccount()
  const rules = walletRules(wallet)
  const level = wallet?.level
  return (
    <>
      <div className="rx-head rx-head-account">
        <TopBar />
        <div className="rx-level">
          <LevelStar level={level?.name ?? 'Plata'} size={112} />
          <span className="rx-level-name">{level?.name ?? 'Tu nivel'}</span>
          <strong className="rx-level-count rx-num">
            {wallet && level ? (level.next ? `${num(wallet.lifetime_points)} / ${num(level.next.min)}` : num(wallet.lifetime_points)) : '…'}
          </strong>
          {wallet && level && (
            <div
              className="rx-level-bar"
              role="progressbar"
              aria-label={level.next ? `Avance hacia ${level.next.name}` : `Nivel ${level.name}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(level.progress * 100)}
            >
              <span style={{ width: `${Math.round(Math.min(1, Math.max(0, level.progress)) * 100)}%` }} />
            </div>
          )}
          <p>{level?.next ? `Recarga para ganar puntos y subir a ${level.next.name}` : wallet ? 'Estás en el nivel más alto. ¡Gracias!' : 'Recarga para ganar puntos y subir de nivel'}</p>
          <Link className="rx-pill rx-pill-white" to="/cuenta/recargar">
            <Icon name="tarjeta" size={26} stroke={1.7} />
            Recargar
          </Link>
        </div>
      </div>
      <div className="rx-body rx-account">
        {walletError && !wallet && (
          <button type="button" className="rx-link" onClick={() => void reloadWallet()}>
            No pudimos cargar tu cuenta. Intentar de nuevo
          </button>
        )}
        <div className="rx-card rx-wallet-row">
          <CoinL size={52} />
          <Link className="rx-figure" to="/cuenta/estado?ver=lempiras">
            <span>Lempiras</span>
            <strong className="rx-num">{wallet ? lempiras(wallet.balance_cents) : '…'}</strong>
          </Link>
          {rules.transfer ? (
            <Link className="rx-pill rx-pill-outline" to="/cuenta/transferir">
              Transferir
            </Link>
          ) : (
            <Link className="rx-pill rx-pill-outline" to="/cuenta/estado?ver=lempiras">
              Movimientos
            </Link>
          )}
        </div>
        {rules.transfer && (
          <Link className="rx-card rx-wallet-row" to="/cuenta/gift-card">
            <span className="rx-figure">
              <span>Gift cards</span>
              <strong>Cargar con tu saldo</strong>
            </span>
          </Link>
        )}
        <div className="rx-card rx-wallet-row">
          <CoinPoints size={52} />
          <Link className="rx-figure" to="/cuenta/estado?ver=puntos">
            <span>Puntos</span>
            <strong className="rx-num">{wallet ? num(wallet.points) : '…'}</strong>
          </Link>
          <Link className="rx-pill rx-pill-outline" to="/cuenta/estado?ver=puntos">
            Movimientos
          </Link>
        </div>
        <Link className="rx-promo-text" to="/cuenta/premios">
          <strong>
            ¿Tienes puntos? <span aria-hidden="true">🤩</span>
          </strong>
          <span>Ganas 1 punto por cada L 10 que recargas o pagas con tu saldo. Juega por premios en los comercios de la red.</span>
        </Link>
        <Link className="rx-row-link" to="/cuenta/estado">
          <span>
            <strong>Estado de cuenta</strong>
            <span className="rx-muted">Tus recargas, pagos y puntos</span>
          </span>
          <Icon name="flecha" size={20} />
        </Link>
      </div>
    </>
  )
}
