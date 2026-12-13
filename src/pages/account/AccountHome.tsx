// Inicio de la billetera: el saldo con «Recargar», los puntos y el nivel, las promociones de la red y sus tarjetas.
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth'
import { AccountIcon, BusinessThumb, LoadError, useAccount, walletRules } from '../../components/AccountShell'
import { openAccountTutorial } from '../../components/AccountTutorial'
import { InstallApp, ThemeSwitch } from '../../components/AppShell'
import WalletCard from '../../components/WalletCard'
import { formatDay, lempiras, num } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import { BRAND } from '../../brand'
import type { Business, CardView, NetworkPromotion, WalletBusinessBalance, WalletSummary } from '../../lib/types'

function Balance() {
  const { wallet, walletError, reloadWallet } = useAccount()
  const rules = walletRules(wallet)
  return (
    <section className="panel stack acct-balance" aria-labelledby="tu-saldo">
      <div className="acct-figure">
        <span id="tu-saldo" className="acct-label">
          {rules.scope === 'negocio' ? 'Tu saldo en total' : 'Tu saldo'}
        </span>
        {wallet ? (
          <strong className="acct-amount">{lempiras(wallet.balance_cents)}</strong>
        ) : walletError ? null : (
          <strong className="acct-amount acct-loading" aria-busy="true">
            <span className="sr-only">Cargando tu saldo…</span>
          </strong>
        )}
      </div>
      {walletError && !wallet && <LoadError message={walletError} onRetry={() => void reloadWallet()} />}
      {/* En Sula el saldo es de cada negocio: se carga en su caja y solo se usa ahí */}
      {wallet && rules.scope === 'negocio' && <BusinessBalances balances={rules.balances} />}
      <div className="acct-actions">
        <Link className="btn btn-primary" to="/cuenta/recargar">
          Recargar
        </Link>
        {rules.transfer && (
          <Link className="btn btn-ghost" to="/cuenta/transferir">
            Transferir
          </Link>
        )}
        {rules.transfer && (
          <Link className="btn btn-ghost" to="/cuenta/gift-card">
            Cargar gift card
          </Link>
        )}
      </div>
    </section>
  )
}

/** «Tu saldo en cada negocio»: logo, nombre y saldo, el de más saldo primero (así lo manda la API). */
function BusinessBalances({ balances }: { balances: WalletBusinessBalance[] }) {
  return (
    <div className="stack" style={{ gap: 8 }}>
      <h2 id="saldo-por-negocio" className="acct-label">
        Tu saldo en cada negocio
      </h2>
      {balances.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>
          Paga en efectivo en caja y muestra tu QR: te cargan el saldo en ese negocio.
        </p>
      ) : (
        <ul className="list" aria-labelledby="saldo-por-negocio">
          {balances.map((b) => (
            <li key={b.business.id} className="list-item acct-row acct-balance-row">
              <BusinessThumb name={b.business.name} logoUrl={b.business.logo_url} />
              <span className="acct-row-text">
                <strong>{b.business.name}</strong>
              </span>
              <span className="acct-move-amount">{lempiras(b.balance_cents)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Puntos y nivel, con la barra de avance hacia el siguiente. */
export function Level({ wallet }: { wallet: WalletSummary }) {
  const { level } = wallet
  const pct = Math.round(Math.min(1, Math.max(0, level.progress)) * 100)
  const left = level.next ? Math.max(0, level.next.min - wallet.lifetime_points) : 0
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="acct-points-row">
        <div className="acct-figure">
          <span className="acct-label">Tus puntos</span>
          <strong className="acct-points">{num(wallet.points)}</strong>
        </div>
        <span className="acct-level">
          <AccountIcon name="puntos" size={16} />
          Nivel {level.name}
        </span>
      </div>
      <div
        className="acct-progress"
        role="progressbar"
        aria-label={level.next ? `Avance hacia ${level.next.name}` : `Nivel ${level.name}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="acct-progress-ends small muted">
        <span>{level.name}</span>
        {level.next && (
          <span className="acct-num">
            {level.next.name} con {num(level.next.min)}
          </span>
        )}
      </div>
      <p className="small" style={{ margin: 0 }}>
        {level.next ? (
          <>
            Te faltan <b className="acct-num">{num(left)}</b> {left === 1 ? 'punto' : 'puntos'} para llegar a {level.next.name}.
          </>
        ) : (
          'Estás en el nivel más alto. ¡Gracias por tu preferencia!'
        )}{' '}
        <span className="muted">Ganas 1 punto por cada L 10 que recargas o pagas con tu saldo.</span>
      </p>
    </div>
  )
}

function Points() {
  const { wallet, walletError } = useAccount()
  return (
    <section className="panel" aria-label="Puntos y nivel">
      {wallet ? <Level wallet={wallet} /> : walletError ? <p className="muted" style={{ margin: 0 }}>No pudimos cargar tus puntos.</p> : <p className="muted" style={{ margin: 0 }}>Cargando tus puntos…</p>}
    </section>
  )
}

function Promotions() {
  const { data: promotions, error, reload } = useApi<NetworkPromotion[]>('/public/promotions')
  return (
    <section className="panel stack" aria-labelledby="promociones">
      <h2 id="promociones">Promociones</h2>
      {error && !promotions && <LoadError message={error} onRetry={() => void reload()} />}
      {!promotions && !error && <p className="muted" style={{ margin: 0 }}>Cargando promociones…</p>}
      {promotions?.length === 0 && (
        <p className="muted" style={{ margin: 0 }}>
          No hay promociones vigentes por ahora. Vuelve pronto.
        </p>
      )}
      {promotions && promotions.length > 0 && (
        <ul className="list">
          {promotions.slice(0, 6).map((p) => (
            <li key={p.id} className="list-item acct-row">
              <BusinessThumb name={p.business.name} logoUrl={p.business.logo_url} />
              <span className="acct-row-text">
                <strong>{p.title}</strong>
                {p.body && <span className="acct-row-body">{p.body}</span>}
                <span className="small muted meta">
                  <span>{p.business.name}</span>
                  {p.ends_on && <span>Hasta el {formatDay(p.ends_on)}</span>}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function MyCards() {
  const { data: cards, error, reload } = useApi<CardView[]>('/wallet')
  return (
    <section className="panel stack" aria-labelledby="tus-tarjetas">
      <h2 id="tus-tarjetas">Tus tarjetas</h2>
      {error && !cards && <LoadError message={error} onRetry={() => void reload()} />}
      {!cards && !error && <p className="muted" style={{ margin: 0 }}>Cargando tus tarjetas…</p>}
      {cards?.length === 0 && (
        <p className="muted" style={{ margin: 0 }}>
          Todavía no tienes tarjetas. <Link to="/cuenta/comercios">Busca un comercio</Link> y únete a su programa.
        </p>
      )}
      {cards && cards.length > 0 && (
        <div className="acct-cards">
          {cards.map((card) => (
            <Link key={card.id} className="acct-card-link" to={`/tarjeta/${card.id}`}>
              <WalletCard
                compact
                type={card.program.type}
                color={card.program.color}
                businessName={card.business.name}
                headline={card.headline}
                stamps={card.stamps}
                stampsGoal={card.program.stamps_goal}
                logoUrl={card.business.logo_url}
                wordmarkUrl={card.business.wordmark_url}
                design={card.program.design}
              />
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}

/** Modo de color, instalar y, si también tiene un negocio, el regreso a su panel. */
function AppSettings() {
  const { user } = useAuth()
  const { data: businesses } = useApi<Business[]>('/businesses')
  return (
    <section className="panel stack" aria-labelledby="la-app">
      <h2 id="la-app">La app</h2>
      <button type="button" className="btn btn-ghost" onClick={openAccountTutorial}>
        Ver cómo funciona
      </button>
      <ThemeSwitch />
      <InstallApp />
      {user && <p className="small muted" style={{ margin: 0 }}>Entraste como {user.email}</p>}
      {businesses && businesses.length > 0 && (
        <Link className="btn btn-ghost" to="/panel">
          Ir al panel de mi negocio
        </Link>
      )}
      {/* En Sula también entran comercios: el camino para crear su programa, sin estorbar al cliente */}
      {!BRAND.walletHome && businesses?.length === 0 && (
        <Link className="small acct-merchant-link" to="/panel">
          ¿Tienes un negocio? Crea tu programa
        </Link>
      )}
    </section>
  )
}

export default function AccountHome() {
  const { user } = useAuth()
  const { wallet, reloadWallet } = useAccount()
  const first = user?.full_name?.trim().split(/\s+/)[0]

  // Al volver al inicio se pide el saldo otra vez (pudo pagar en caja); la primera vez ya lo pidió la barra.
  useEffect(() => {
    if (wallet) void reloadWallet()
  }, [])

  return (
    <div className="stack">
      <h1 className="acct-hello">{first ? `¡Hola, ${first}!` : '¡Hola!'}</h1>
      <Balance />
      <Points />
      <Promotions />
      <MyCards />
      <AppSettings />
    </div>
  )
}
