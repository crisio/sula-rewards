// Inicio: el saludo sobre la cabecera de color, la tarjeta con el saldo y «Recargar», los puntos y el nivel; luego las
// promociones de la red en un carrusel y las tarjetas del cliente.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth'
import { useAccount } from '../../components/AccountShell'
import { Art, CoinL, CoinPoints, Icon, TopBar } from '../../components/RewardsApp'
import { BRAND_ART, type ArtName } from '../../brand'
import WalletCard from '../../components/WalletCard'
import { formatDay, lempiras, num } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import type { CardView, NetworkPromotion } from '../../lib/types'

/** Unas chispas sobre la cabecera. */
function Sparkles() {
  return (
    <svg className="rx-sparkles" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
      {[
        [18, 30, 1.6], [64, 92, 1.2], [110, 18, 1.4], [150, 70, 1], [205, 28, 1.8], [248, 96, 1.2], [290, 50, 1.4], [336, 16, 1],
        [372, 78, 1.6], [92, 56, 0.9], [318, 104, 0.9], [180, 108, 1.1],
      ].map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} />
      ))}
      {[
        [40, 60], [236, 62], [352, 40], [130, 100],
      ].map(([x, y], i) => (
        <path key={i} d={`M${x} ${y - 7}v14M${x - 7} ${y}h14M${x - 5} ${y - 5}l10 10M${x + 5} ${y - 5}l-10 10`} />
      ))}
    </svg>
  )
}

function BalanceCard() {
  const { wallet, walletError, reloadWallet } = useAccount()
  const level = wallet?.level
  return (
    <section className="rx-card rx-home-card" aria-label="Tu saldo y tus puntos">
      <div className="rx-home-saldo">
        <Art name="wallet" size={64} fallback={<CoinL size={64} />} />
        <span className="rx-figure">
          <span>Saldo</span>
          <strong className="rx-num">{wallet ? lempiras(wallet.balance_cents) : walletError ? '—' : '…'}</strong>
        </span>
        <Link className="rx-pill rx-pill-outline" to="/cuenta/recargar">
          Recargar
        </Link>
      </div>
      {walletError && !wallet && (
        <button type="button" className="rx-link" onClick={() => void reloadWallet()}>
          No pudimos cargar tu saldo. Intentar de nuevo
        </button>
      )}
      <div className="rx-home-stats">
        <Link to="/cuenta/estado?ver=puntos">
          <CoinPoints size={30} />
          <span>
            <strong className="rx-num">{wallet ? num(wallet.points) : '…'}</strong>
            <span>Puntos</span>
          </span>
        </Link>
        <Link to="/cuenta/saldo">
          <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true" className="rx-stat-star">
            <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z" />
          </svg>
          <span>
            <strong className="rx-num">{wallet && level ? (level.next ? `${num(wallet.lifetime_points)}/${num(level.next.min)}` : num(wallet.lifetime_points)) : '…'}</strong>
            <span>{level?.name ?? 'Nivel'}</span>
          </span>
        </Link>
      </div>
    </section>
  )
}

/** Los accesos de inicio con los dibujos de la marca (solo si la marca los trae: brands/<id>/art/). */
const SHORTCUTS: { to: string; art: ArtName; label: string }[] = [
  { to: '/cuenta/recargar', art: 'card', label: 'Recargar' },
  { to: '/cuenta/qr', art: 'phone', label: 'Pagar' },
  { to: '/cuenta/transferir', art: 'transfer', label: 'Enviar' },
  { to: '/cuenta/comercios', art: 'store', label: 'Comercios' },
]

function Shortcuts() {
  if (!SHORTCUTS.every((s) => BRAND_ART[s.art])) return null
  return (
    <nav className="rx-shortcuts" aria-label="Accesos">
      {SHORTCUTS.map((s) => (
        <Link key={s.to} to={s.to}>
          <Art name={s.art} size={56} />
          <span>{s.label}</span>
        </Link>
      ))}
    </nav>
  )
}

/** Las promociones de la red, una por pantalla, con los puntitos debajo. */
function Banners() {
  const { data: promotions } = useApi<NetworkPromotion[]>('/public/promotions')
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const list = promotions?.slice(0, 6) ?? []

  // Pasa sola cada 5 s, salvo que la persona prefiera menos movimiento.
  useEffect(() => {
    if (list.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => {
      const el = track.current
      if (!el) return
      const next = (Math.round(el.scrollLeft / el.clientWidth) + 1) % list.length
      el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' })
    }, 5000)
    return () => window.clearInterval(timer)
  }, [list.length])

  if (!promotions) return <div className="rx-banner rx-banner-wait" aria-hidden="true" />
  if (list.length === 0) {
    return (
      <Link className="rx-banner rx-banner-0" to="/cuenta/recargar">
        <span className="rx-banner-kicker">Recarga y gana</span>
        <strong>1 punto por cada L 10</strong>
        <span>Recarga tu saldo con tu tarjeta y paga con tu QR en los comercios de la red.</span>
      </Link>
    )
  }
  return (
    <section aria-label="Promociones">
      <div className="rx-banners" ref={track} onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {list.map((p, i) => (
          <article key={p.id} className={`rx-banner rx-banner-${i % 3}`}>
            <span className="rx-banner-kicker">{p.business.name}</span>
            <strong>{p.title}</strong>
            {p.body && <span>{p.body}</span>}
            {p.ends_on && <span className="rx-banner-until">Hasta el {formatDay(p.ends_on)}</span>}
          </article>
        ))}
      </div>
      {list.length > 1 && (
        <div className="rx-dots" aria-hidden="true">
          {list.map((p, i) => (
            <span key={p.id} className={i === index ? 'on' : undefined} />
          ))}
        </div>
      )}
    </section>
  )
}

function MyCards() {
  const { data: cards } = useApi<CardView[]>('/wallet')
  if (!cards) return null
  return (
    <section className="rx-section" aria-labelledby="tus-tarjetas">
      <h2 id="tus-tarjetas" className="rx-h2">
        Tus tarjetas
      </h2>
      {cards.length === 0 ? (
        <p className="rx-muted">
          Todavía no tienes tarjetas. <Link to="/cuenta/comercios">Busca un comercio</Link> y únete a su programa.
        </p>
      ) : (
        <div className="rx-scroller">
          {cards.map((card) => (
            <Link key={card.id} className="rx-scroller-item" to={`/tarjeta/${card.id}`}>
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

export default function Inicio() {
  const { user } = useAuth()
  const { wallet, reloadWallet } = useAccount()
  const name = user?.full_name?.trim()

  // Al volver al inicio se pide el saldo otra vez (pudo pagar en caja); la primera vez ya lo pidió el marco.
  useEffect(() => {
    if (wallet) void reloadWallet()
  }, [])

  return (
    <>
      <div className="rx-head rx-head-home">
        <TopBar />
        <Sparkles />
        <h1 className="rx-hello">
          ¡Hola! {name || ''} <span aria-hidden="true">👋</span>
        </h1>
      </div>
      <div className="rx-body rx-home">
        <BalanceCard />
        <Shortcuts />
        <Banners />
        <MyCards />
        <Link className="rx-row-link" to="/cuenta/comercios">
          <span>
            <strong>Comercios de la red</strong>
            <span className="rx-muted">Dónde pagar con tu saldo y sumar premios</span>
          </span>
          <Icon name="flecha" size={20} />
        </Link>
      </div>
    </>
  )
}
