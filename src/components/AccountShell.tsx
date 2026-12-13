// La app del cliente (/cuenta, solo marcas con `wallet`): una columna de 520 px pensada para el teléfono, con la barra
// de abajo (Inicio, Estado de cuenta, Mi QR al centro, Premios y Comercios). No usa el marco del panel (AppShell).
import { Suspense, useEffect, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { Link, NavLink, Outlet, useOutletContext } from 'react-router-dom'
import { useAuth } from '../auth'
import { useApi } from '../lib/useApi'
import type { WalletSummary } from '../lib/types'
import AccountTutorial from './AccountTutorial'
import Logo from './Logo'

/** Íconos de trazo de la billetera (24×24). */
const ICONS: Record<string, ReactNode> = {
  inicio: <path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />,
  estado: <path d="M7 3h10a1 1 0 0 1 1 1v17l-3-2-3 2-3-2-3 2V4a1 1 0 0 1 1-1zm2 5h6m-6 4h6m-6 4h3" />,
  qr: <path d="M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h2v2h-2zm4 0h2m-2 4h2v2m-6-2v2h2" />,
  premios: <path d="M4 9h16v4H4zm1 4h14v7H5zm7-4v11m0-11c-2-3-6-3-6-1s4 1 6 1zm0 0c2-3 6-3 6-1s-4 1-6 1z" />,
  comercios: <path d="M4 10v10h16V10M3 10l2-6h14l2 6M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M10 20v-5h4v5" />,
  recarga: <path d="M12 4v11m-4-4 4 4 4-4M5 20h14" />,
  pago: <path d="M5 8h14l-1 12H6zm4 0V7a3 3 0 0 1 6 0v1" />,
  envio: <path d="M7 17 17 7m-8 0h8v8" />,
  recibido: <path d="M17 7 7 17m8 0H7V9" />,
  giftcard: <path d="M3 7h18v12H3zm0 4h18M12 7v12M12 7c-1.5-3-5-3-5-1s3.5 1 5 1zm0 0c1.5-3 5-3 5-1s-3.5 1-5 1z" />,
  puntos: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
}

export function AccountIcon({ name, size = 22 }: { name: keyof typeof ICONS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  )
}

/** Lo que comparten las pantallas de la billetera: el saldo, los puntos y el nivel (GET /me/wallet). */
export interface AccountContext {
  wallet: WalletSummary | null
  walletError: string | null
  reloadWallet: () => Promise<void>
  setWallet: Dispatch<SetStateAction<WalletSummary | null>>
}

export const useAccount = () => useOutletContext<AccountContext>()

/** Cómo funciona la billetera de esta marca. Si la API todavía no manda estos datos, es como ClinPays: un saldo para toda
 * la red, recarga de prueba y transferencias. */
export function walletRules(wallet: WalletSummary | null) {
  return {
    scope: wallet?.scope ?? 'red',
    topup: wallet?.topup ?? 'demo',
    transfer: wallet?.transfer ?? true,
    balances: wallet?.balances ?? [],
  }
}

/** El título de cada pantalla, con el regreso si no es una de la barra de abajo. */
export function AccountTitle({ title, back, children }: { title: string; back?: { to: string; label: string }; children?: ReactNode }) {
  return (
    <div className="acct-title">
      {back && (
        <Link className="acct-back" to={back.to}>
          ‹ {back.label}
        </Link>
      )}
      <h1>{title}</h1>
      {children && <p className="muted" style={{ margin: 0 }}>{children}</p>}
    </div>
  )
}

/** Un error al cargar, con el botón para volver a intentar. */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="notice notice-error acct-error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="link-btn" onClick={onRetry}>
          Intentar de nuevo
        </button>
      )}
    </div>
  )
}

/** El logo del comercio en chico, o su inicial. */
export function BusinessThumb({ name, logoUrl }: { name: string; logoUrl?: string | null }) {
  return logoUrl ? (
    <img className="acct-thumb" src={logoUrl} alt="" />
  ) : (
    <span className="acct-thumb acct-thumb-empty" aria-hidden="true">
      {name.trim().charAt(0).toUpperCase()}
    </span>
  )
}

// Las pantallas se cargan aparte; al abrir la billetera se bajan todas, así cambiar de pestaña es inmediato.
const preloadPages = () =>
  Promise.allSettled([
    import('../pages/account/AccountHome'),
    import('../pages/account/Statement'),
    import('../pages/account/PayQr'),
    import('../pages/account/Prizes'),
    import('../pages/account/Merchants'),
    import('../pages/account/TopUp'),
    import('../pages/account/Transfer'),
  ])

const TABS = [
  { to: '/cuenta', icon: 'inicio', label: 'Inicio', end: true },
  // En el teléfono solo cabe «Estado»; desde 440 px se lee completo.
  { to: '/cuenta/estado', icon: 'estado', label: 'Estado', more: ' de cuenta' },
  { to: '/cuenta/qr', icon: 'qr', label: 'Mi QR', center: true },
  { to: '/cuenta/premios', icon: 'premios', label: 'Premios' },
  { to: '/cuenta/comercios', icon: 'comercios', label: 'Comercios' },
]

export default function AccountShell() {
  const { signOut } = useAuth()
  const { data: wallet, error: walletError, reload: reloadWallet, setData: setWallet } = useApi<WalletSummary>('/me/wallet')

  useEffect(() => {
    void preloadPages()
  }, [])

  const context: AccountContext = { wallet, walletError, reloadWallet, setWallet }
  return (
    <div className="acct">
      <header className="acct-top no-print">
        <Logo to="/cuenta" />
        <button type="button" className="btn btn-ghost" onClick={() => void signOut()}>
          Salir
        </button>
      </header>
      <main className="acct-main">
        {/* Las pantallas se cargan al entrar: mientras, la barra de abajo se queda */}
        <Suspense fallback={<p className="center muted" style={{ paddingTop: 48 }}>Cargando…</p>}>
          <Outlet context={context} />
        </Suspense>
      </main>
      <AccountTutorial wallet={wallet} />
      <nav className="acct-nav no-print" aria-label="Billetera">
        <div className="acct-nav-in">
          {TABS.map((tab) => (
            <NavLink key={tab.to} to={tab.to} end={tab.end} className={tab.center ? 'acct-nav-qr' : undefined} aria-label={tab.more ? tab.label + tab.more : undefined}>
              {tab.center ? (
                <span className="acct-nav-bubble">
                  <AccountIcon name={tab.icon} size={24} />
                </span>
              ) : (
                <AccountIcon name={tab.icon} />
              )}
              <span aria-hidden={tab.more ? true : undefined}>
                {tab.label}
                {tab.more && <span className="acct-nav-more">{tab.more}</span>}
              </span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
