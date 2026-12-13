// La app del cliente de ClinPays Rewards (/cuenta en las marcas con `walletHome`): el mismo recorrido de las apps de
// recompensas de cafeterías y comida rápida que conoce la gente (cabecera de color con el saludo, la tarjeta del saldo
// encima, botones de píldora, el QR flotante y la recarga con su método de pago), con los colores de la marca.
// Las pantallas de la billetera de Sula (AccountShell) siguen igual; esta comparte su contexto (useAccount).
import '@fontsource/poppins/latin-400.css'
import '@fontsource/poppins/latin-500.css'
import '@fontsource/poppins/latin-600.css'
import '@fontsource/poppins/latin-700.css'
import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { BRAND, BRAND_ART, BRAND_MARK, OPERATOR, OPERATOR_LOGO, type ArtName } from '../brand'
import { BrandBadge } from './CardCheckout'
import { useApi } from '../lib/useApi'
import { formatDay } from '../lib/format'
import type { Business, NetworkPromotion, WalletSummary } from '../lib/types'
import { BrandTag } from './AppBackBar'
import type { AccountContext } from './AccountShell'
import { BusinessThumb } from './AccountShell'
import AccountTutorial, { openAccountTutorial } from './AccountTutorial'
import { InstallApp, ThemeSwitch } from './AppShell'

/** Íconos de trazo (24×24), como los de la barra de abajo. */
const PATHS: Record<string, ReactNode> = {
  inicio: <path d="M3.5 11 12 3.8l8.5 7.2V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z" />,
  cuenta: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
      <path d="M2.5 10h19M6.5 15h4" />
    </>
  ),
  comercios: <path d="M4 10.5V20h16v-9.5M3 10l1.6-5h14.8L21 10a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M9.5 20v-5h5v5" />,
  premios: (
    <>
      <rect x="3.5" y="8" width="17" height="4.5" rx="1" />
      <path d="M5 12.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7.5M12 8v13M12 8C10.5 4.5 7 4 7 6.2S10 8 12 8zm0 0c1.5-3.5 5-4 5-1.8S14 8 12 8z" />
    </>
  ),
  qr: <path d="M4 4h5v5H4zm11 0h5v5h-5zM4 15h5v5H4zm11 0h2v2h-2zm3 0h2m-2 3v2h2m-5 0h2M7 7h-.01M17.5 6.5h-.01M6.5 17.5h-.01" />,
  menu: <path d="M12 5h.01M12 12h.01M12 19h.01" />,
  campana: <path d="M6 10a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 16 6 10zm4 10.5a2 2 0 0 0 4 0" />,
  atras: <path d="m15 5-7 7 7 7" />,
  cerrar: <path d="M6 6l12 12M18 6 6 18" />,
  recargar: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v8m-3.5-3.5L12 15.5l3.5-3.5" />
    </>
  ),
  tarjeta: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M3 10h18M7 14.5h4" />
    </>
  ),
  mas: <path d="M12 5v14M5 12h14" />,
  flecha: <path d="m9 5 7 7-7 7" />,
  estado: <path d="M7 3h10a1 1 0 0 1 1 1v17l-3-2-3 2-3-2-3 2V4a1 1 0 0 1 1-1zm2 5h6m-6 4h6m-6 4h3" />,
  enviar: <path d="M7 17 17 7m-8 0h8v8" />,
  ok: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  candado: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  ayuda: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 17h.01" />
    </>
  ),
  salir: <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" />,
  panel: <path d="M4 4h7v7H4zm9 0h7v4h-7zM4 13h7v7H4zm9-3h7v10h-7z" />,
}

export function Icon({ name, size = 24, stroke = 1.8 }: { name: string; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'menu' ? 3 : stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}

/** Un dibujo de la marca (brands/<id>/art/), si lo trae; si no, lo que se pase en «fallback». */
export function Art({ name, size = 48, fallback = null }: { name: ArtName; size?: number; fallback?: ReactNode }) {
  const src = BRAND_ART[name]
  return src ? <img className="rx-art" src={src} width={size} height={size} alt="" /> : <>{fallback}</>
}

/** La moneda dorada de los lempiras. */
export function CoinL({ size = 48 }: { size?: number }) {
  return (
    <svg className="rx-coin" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="rx-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6c766" />
          <stop offset="1" stopColor="#dc9424" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="23" fill="#f1cd78" />
      <circle cx="24" cy="24" r="19.5" fill="url(#rx-gold)" />
      <path d="M20 14.5v18h9" fill="none" stroke="#fff8e8" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** La moneda de los puntos: la estrella sobre el color de la marca. */
export function CoinPoints({ size = 48 }: { size?: number }) {
  return (
    <svg className="rx-coin" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="rx-pts" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffb066" />
          <stop offset="1" stopColor="#e8690c" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="23" fill="#ffc690" />
      <circle cx="24" cy="24" r="19.5" fill="url(#rx-pts)" />
      <path d="M24 13.5l3.1 6.4 7 1-5.1 4.9 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-4.9 7-1z" fill="#fff6ec" />
    </svg>
  )
}

const LEVEL_COLORS: Record<string, [string, string]> = {
  bronce: ['#e3a774', '#b5703c'],
  plata: ['#e4e6ea', '#a6abb3'],
  oro: ['#ffd96b', '#e0a91c'],
  platino: ['#dfe9f2', '#8fa6bd'],
}

/** La estrella del nivel, con el color de ese nivel. */
export function LevelStar({ level, size = 120 }: { level: string; size?: number }) {
  const key = level.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const [light, dark] = LEVEL_COLORS[key] ?? LEVEL_COLORS.plata
  const id = `rx-star-${key}`
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
      </defs>
      <path
        d="M60 8c2.4 0 4.2 1.4 5.3 3.6l12 24.3 26.8 3.9c5 .7 7 6.9 3.4 10.4L88 69.1l4.6 26.7c.9 5-4.4 8.8-8.9 6.4L60 89.6l-23.9 12.6c-4.5 2.4-9.8-1.4-8.9-6.4L31.8 69 12.5 50.2c-3.6-3.5-1.6-9.7 3.4-10.4l26.8-3.9 12-24.3C55.8 9.4 57.6 8 60 8z"
        fill={`url(#${id})`}
      />
      <path d="M47 33.5c3.5-7.5 7-14 10-17 1.4-1.4 2.6-.4 2 1.3l-6.6 17.2c-.8 2-6.4 1.3-5.4-1.5z" fill="#fff" opacity="0.55" />
    </svg>
  )
}

/** El dibujo de cuando no hay nada: el ícono sobre unas nubes suaves. */
export function EmptyArt({ icon, title, text }: { icon: 'tarjeta' | 'estado'; title: string; text: string }) {
  const art = BRAND_ART[icon === 'tarjeta' ? 'card' : 'docs']
  if (art) {
    return (
      <div className="rx-empty">
        <img className="rx-art" src={art} width={120} height={120} alt="" />
        <strong>{title}</strong>
        <span>{text}</span>
      </div>
    )
  }
  return (
    <div className="rx-empty">
      <svg width="200" height="120" viewBox="0 0 200 120" aria-hidden="true">
        <g className="rx-empty-cloud">
          <rect x="18" y="40" width="80" height="22" rx="11" />
          <rect x="0" y="62" width="70" height="22" rx="11" />
          <rect x="36" y="84" width="128" height="22" rx="11" />
          <rect x="120" y="34" width="62" height="22" rx="11" />
          <rect x="132" y="58" width="68" height="22" rx="11" />
          <circle cx="188" cy="98" r="8" />
        </g>
        {icon === 'tarjeta' ? (
          <g className="rx-empty-icon">
            <rect x="62" y="22" width="76" height="66" rx="9" />
            <path d="M62 42h76M76 66h22" />
          </g>
        ) : (
          <g className="rx-empty-icon">
            <rect x="70" y="12" width="60" height="78" rx="10" />
            <path d="M84 32h32M84 48h24M84 64h10" />
          </g>
        )}
      </svg>
      <strong>{title}</strong>
      <span>{text}</span>
    </div>
  )
}

/** «Pagos procesados por ClinPays» con su logo y las tarjetas que acepta: va en todo lo que cobra con tarjeta. */
export function ProcessedBy({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`rx-processed${compact ? ' rx-processed-compact' : ''}`}>
      <span className="rx-processed-by">
        <span>Pagos procesados por</span>
        {OPERATOR_LOGO ? <img src={OPERATOR_LOGO} alt={OPERATOR} /> : <strong>{OPERATOR}</strong>}
      </span>
      <span className="rx-processed-cards" aria-label="Aceptamos Visa, Mastercard y American Express">
        <BrandBadge brand="visa" />
        <BrandBadge brand="mastercard" />
        <BrandBadge brand="amex" />
      </span>
    </div>
  )
}

/** La barra de arriba de las pantallas que se abren encima (recargar, el QR, el estado): ‹ para regresar y ✕ para salir. */
export function SubBar({ close = true, back }: { close?: boolean; back?: string }) {
  const navigate = useNavigate()
  return (
    <header className="rx-subbar no-print">
      <button type="button" className="rx-back" onClick={() => (back ? navigate(back) : window.history.length > 1 ? navigate(-1) : navigate('/cuenta'))}>
        <Icon name="atras" size={26} stroke={2} />
        <span>Regresar</span>
      </button>
      <BrandTag />
      {close ? (
        <Link className="rx-iconbtn" to="/cuenta" aria-label="Cerrar">
          <Icon name="cerrar" size={26} stroke={1.8} />
        </Link>
      ) : (
        <span className="rx-subbar-spacer" aria-hidden="true" />
      )}
    </header>
  )
}

/** Una hoja que sube desde abajo (el menú y los avisos). */
function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="rx-sheet-back" onClick={onClose}>
      <div className="rx-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <span className="rx-sheet-grip" aria-hidden="true" />
        <div className="rx-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="rx-iconbtn" aria-label="Cerrar" onClick={onClose}>
            <Icon name="cerrar" size={24} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function MenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, signOut } = useAuth()
  const { data: businesses } = useApi<Business[]>('/businesses')
  return (
    <Sheet title="Menú" open={open} onClose={onClose}>
      {user && (
        <div className="rx-me">
          <span className="rx-me-avatar" aria-hidden="true">
            {(user.full_name || user.email).trim().charAt(0).toUpperCase()}
          </span>
          <span>
            <strong>{user.full_name || 'Tu cuenta'}</strong>
            <span className="rx-muted">{user.email}</span>
          </span>
        </div>
      )}
      <nav className="rx-menu" aria-label="Opciones">
        <Link to="/cuenta/estado" onClick={onClose}>
          <Icon name="estado" /> Estado de cuenta <Icon name="flecha" size={18} />
        </Link>
        <Link to="/cuenta/recargar" onClick={onClose}>
          <Icon name="tarjeta" /> Métodos de pago <Icon name="flecha" size={18} />
        </Link>
        <button
          type="button"
          onClick={() => {
            onClose()
            openAccountTutorial()
          }}
        >
          <Icon name="ayuda" /> Cómo funciona <Icon name="flecha" size={18} />
        </button>
        {businesses && businesses.length > 0 && (
          <Link to="/panel" onClick={onClose}>
            <Icon name="panel" /> Panel de mi negocio <Icon name="flecha" size={18} />
          </Link>
        )}
        <button type="button" onClick={() => void signOut()}>
          <Icon name="salir" /> Cerrar sesión <span />
        </button>
      </nav>
      <div className="rx-menu-extra">
        <ThemeSwitch />
        <InstallApp />
      </div>
    </Sheet>
  )
}

function NewsSheet({ open, onClose, promotions }: { open: boolean; onClose: () => void; promotions: NetworkPromotion[] | null }) {
  return (
    <Sheet title="Avisos" open={open} onClose={onClose}>
      {!promotions ? (
        <p className="rx-muted">Cargando…</p>
      ) : promotions.length === 0 ? (
        <p className="rx-muted">No tienes avisos nuevos.</p>
      ) : (
        <ul className="rx-news">
          {promotions.map((p) => (
            <li key={p.id}>
              <BusinessThumb name={p.business.name} logoUrl={p.business.logo_url} />
              <span>
                <strong>{p.title}</strong>
                {p.body && <span>{p.body}</span>}
                <span className="rx-muted">
                  {p.business.name}
                  {p.ends_on ? `, hasta el ${formatDay(p.ends_on)}` : ''}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

/** La cabecera de color de Inicio y Cuenta: ⋮ (menú), el nombre de la app y la campana (avisos). */
export function TopBar() {
  const navigate = useNavigate()
  const home = useLocation().pathname.replace(/\/$/, '') === '/cuenta'
  const [sheet, setSheet] = useState<'menu' | 'avisos' | null>(null)
  const { data: promotions } = useApi<NetworkPromotion[]>('/public/promotions')
  const count = promotions?.length ?? 0
  return (
    <>
      <header className="rx-topbar no-print">
        <span className="rx-topbar-left">
          {!home && (
            <button type="button" className="rx-iconbtn" aria-label="Regresar" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/cuenta'))}>
              <Icon name="atras" size={26} stroke={2.2} />
            </button>
          )}
          <button type="button" className="rx-iconbtn" aria-label="Menú" onClick={() => setSheet('menu')}>
            <Icon name="menu" size={26} />
          </button>
        </span>
        <span className="rx-topbar-title">
          {BRAND.logo === 'image' && <img src={BRAND_MARK} alt="" />}
          {BRAND.name}
        </span>
        <button type="button" className="rx-iconbtn rx-bell" aria-label={count ? `Avisos: ${count}` : 'Avisos'} onClick={() => setSheet('avisos')}>
          <Icon name="campana" size={26} />
          {count > 0 && <span className="rx-badge">{count > 9 ? '9+' : count}</span>}
        </button>
      </header>
      <MenuSheet open={sheet === 'menu'} onClose={() => setSheet(null)} />
      <NewsSheet open={sheet === 'avisos'} onClose={() => setSheet(null)} promotions={promotions} />
    </>
  )
}

const preloadPages = () =>
  Promise.allSettled([
    import('../pages/rewards/Inicio'),
    import('../pages/rewards/Cuenta'),
    import('../pages/rewards/Recargar'),
    import('../pages/rewards/AgregarTarjeta'),
    import('../pages/rewards/MiQr'),
    import('../pages/rewards/Estado'),
    import('../pages/account/Prizes'),
    import('../pages/account/Merchants'),
    import('../pages/account/Transfer'),
  ])

const TABS = [
  { to: '/cuenta', icon: 'inicio', label: 'Inicio', end: true },
  { to: '/cuenta/saldo', icon: 'cuenta', label: 'Cuenta' },
  { to: '/cuenta/comercios', icon: 'comercios', label: 'Comercios' },
  { to: '/cuenta/premios', icon: 'premios', label: 'Premios' },
]

/** Las pantallas que se abren encima, sin la barra de abajo ni el QR flotante. */
const FULL = /^\/cuenta\/(recargar|qr|estado|transferir|gift-card)/

export default function RewardsApp() {
  const { pathname } = useLocation()
  const { data: wallet, error: walletError, reload: reloadWallet, setData: setWallet } = useApi<WalletSummary>('/me/wallet')
  const full = FULL.test(pathname)
  // Premios y Comercios son las pantallas de siempre: llevan la cabecera de color encima; Transferir, la de regreso.
  const plainHead = /^\/cuenta\/(premios|comercios)/.test(pathname)
  const transfer = /^\/cuenta\/(transferir|gift-card)/.test(pathname)

  useEffect(() => {
    void preloadPages()
  }, [])
  // Cada pantalla empieza arriba.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  const context: AccountContext = { wallet, walletError, reloadWallet, setWallet }
  return (
    <div className={`rx${full ? ' rx-full' : ''}`}>
      {plainHead && (
        <div className="rx-head rx-head-plain">
          <TopBar />
        </div>
      )}
      {transfer && <SubBar />}
      <Suspense fallback={<p className="rx-loading">Cargando…</p>}>
        <Outlet context={context} />
      </Suspense>
      <AccountTutorial wallet={wallet} />
      {!full && (
        <>
          <Link className="rx-fab no-print" to="/cuenta/qr" aria-label="Mi QR para pagar">
            <Icon name="qr" size={34} stroke={2} />
          </Link>
          <nav className="rx-nav no-print" aria-label="Secciones">
            <div className="rx-nav-in">
              {TABS.map((tab) => (
                <NavLink key={tab.to} to={tab.to} end={tab.end}>
                  <Icon name={tab.icon} size={30} stroke={1.6} />
                  <span>{tab.label}</span>
                </NavLink>
              ))}
            </div>
          </nav>
        </>
      )}
    </div>
  )
}
