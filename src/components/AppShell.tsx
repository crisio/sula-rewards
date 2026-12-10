// El marco del panel. En computadora y tablet (960 px o más): el menú fijo a la izquierda y el trabajo a la derecha.
// En el teléfono el menú no se ve: cada página trae su barra de arriba (PanelBar), como antes.
import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth'
import { BRAND } from '../brand'
import { useBusinesses } from '../lib/business'
import { isDemoCustomer, isDemoUser } from '../lib/demo'
import { isInstalled, isSafari, useInstall } from '../lib/install'
import { setTheme, useTheme, type Theme } from '../lib/theme'
import { useApi } from '../lib/useApi'
import type { Program } from '../lib/types'
import { TypeIcon } from './Icons'
import Logo from './Logo'

/** Íconos de trazo del menú (24×24). */
const ICONS: Record<string, ReactNode> = {
  inicio: <path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />,
  tablero: <path d="M5 20V11m7 9V5m7 15v-6" />,
  escanear: <path d="M4 8V5h3m10 0h3v3m0 8v3h-3M7 19H4v-3m3-4h10" />,
  nuevo: <path d="M12 5v14m-7-7h14" />,
  claude: <path d="M12 3v5m0 8v5m9-9h-5m-8 0H3m15.4-6.4-3.5 3.5m-5.8 5.8-3.5 3.5m12.8 0-3.5-3.5M9.1 9.1 5.6 5.6" />,
  red: <path d="M4 20h16M6 20V9l6-4 6 4v11M10 20v-5h4v5" />,
  guia: <path d="M5 4h9a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4zm0 12a4 4 0 0 1 4-4h9" />,
  salir: <path d="M14 4h5v16h-5M10 8l-4 4 4 4m-4-4h11" />,
  instalar: <path d="M12 4v11m-4-4 4 4 4-4M5 20h14" />,
  billetera: <path d="M4 7.5A1.5 1.5 0 0 1 5.5 6H18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zm0 0L15 3.5V6m1 7.5h.01" />,
}

function Icon({ name }: { name: string }) {
  return (
    <svg className="side-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  )
}

/** Día, noche o automático. */
export function ThemeSwitch() {
  const theme = useTheme()
  const options: [Theme, string][] = [
    ['auto', 'Auto'],
    ['light', 'Día'],
    ['dark', 'Noche'],
  ]
  return (
    <div className="segmented theme-switch" role="radiogroup" aria-label="Modo de color">
      {options.map(([value, label]) => (
        <button key={value} type="button" role="radio" aria-checked={theme === value} aria-pressed={theme === value} onClick={() => setTheme(value)}>
          {label}
        </button>
      ))}
    </div>
  )
}

/** Instalar como app: con el botón del navegador o, en Safari, explicando cómo. */
export function InstallApp({ compact = false }: { compact?: boolean }) {
  const { canPrompt, install } = useInstall()
  if (isInstalled()) return null
  if (canPrompt) {
    return (
      <button type="button" className={compact ? 'side-link' : 'btn btn-ghost'} onClick={() => void install()}>
        {compact && <Icon name="instalar" />}
        Instalar la app
      </button>
    )
  }
  if (!isSafari()) return null
  return (
    <p className="small muted install-hint">
      Para instalarla: {/iPhone|iPad/.test(navigator.userAgent) ? 'toca Compartir y «Agregar a inicio».' : 'en el menú Archivo, «Agregar al Dock».'}
    </p>
  )
}

// Las páginas del panel se cargan aparte; al abrir el panel se bajan todas, así cambiar de página es inmediato.
const preloadPages = () =>
  Promise.allSettled([
    import('../pages/PanelHome'),
    import('../pages/Dashboard'),
    import('../pages/Scan'),
    import('../pages/ProgramPage'),
    import('../pages/NewProgram'),
    import('../pages/StaffCardPage'),
    import('../pages/Assistant'),
    import('../pages/BackOffice'),
  ])

function Sidebar() {
  const { user, signOut } = useAuth()
  const { current } = useBusinesses()
  const { data: programs } = useApi<Program[]>(current ? `/businesses/${current.id}/programs` : null)
  const location = useLocation()
  const operator = isDemoUser(user) || location.pathname.startsWith('/bo')
  // El botón tocado se marca al momento, aunque la página nueva tarde un poco en aparecer.
  const [pending, setPending] = useState<string | null>(null)
  useEffect(() => setPending(null), [location.pathname])
  useEffect(() => {
    void preloadPages()
  }, [])
  const linkClass = (to: string) => ({ isActive }: { isActive: boolean }) =>
    `side-link${isActive || pending === to ? ' active' : ''}${pending === to ? ' pending' : ''}`
  const go = (to: string) => () => setPending(to)

  return (
    <aside className="sidebar no-print" aria-label="Menú">
      <div className="side-brand">
        <Logo to="/panel" />
      </div>
      {current && <p className="side-business">{current.name}</p>}
      <nav className="side-nav">
        <NavLink className={linkClass('/panel')} onClick={go('/panel')} to="/panel" end>
          <Icon name="inicio" /> Inicio
        </NavLink>
        <NavLink className={linkClass('/panel/tablero')} onClick={go('/panel/tablero')} to="/panel/tablero">
          <Icon name="tablero" /> Tablero
        </NavLink>
        <NavLink className={linkClass('/panel/escanear')} onClick={go('/panel/escanear')} to="/panel/escanear">
          <Icon name="escanear" /> Escanear tarjeta
        </NavLink>

        <p className="side-label">Programas</p>
        {programs?.map((p) => (
          <NavLink
            key={p.id}
            className={(state) => `${linkClass(`/panel/programas/${p.id}`)(state)} side-program`}
            onClick={go(`/panel/programas/${p.id}`)}
            to={`/panel/programas/${p.id}`}
          >
            <span className="side-dot" style={{ background: p.color }}>
              <TypeIcon type={p.type} size={12} />
            </span>
            <span className="side-text">{p.name}</span>
          </NavLink>
        ))}
        <NavLink className={linkClass('/panel/programas/nuevo')} onClick={go('/panel/programas/nuevo')} to="/panel/programas/nuevo" end>
          <Icon name="nuevo" /> Nuevo programa
        </NavLink>

        <p className="side-label">Más</p>
        <NavLink className={linkClass('/panel/asistente')} onClick={go('/panel/asistente')} to="/panel/asistente">
          <Icon name="claude" /> Asistente
        </NavLink>
        {operator && (
          <NavLink className={linkClass('/bo')} onClick={go('/bo')} to="/bo">
            <Icon name="red" /> Back office
          </NavLink>
        )}
        <NavLink className={linkClass('/guia')} onClick={go('/guia')} to="/guia">
          <Icon name="guia" /> Cómo se usa
        </NavLink>
        {BRAND.wallet && (
          <NavLink className={linkClass('/cuenta')} onClick={go('/cuenta')} to="/cuenta">
            <Icon name="billetera" /> Mi cuenta de cliente
          </NavLink>
        )}
      </nav>

      <div className="side-foot">
        <ThemeSwitch />
        <InstallApp compact />
        {user && <p className="side-user small muted">{isDemoUser(user) ? `Demo de ${BRAND.name}` : user.email}</p>}
        <button type="button" className="side-link" onClick={() => void signOut()}>
          <Icon name="salir" /> Salir
        </button>
      </div>
    </aside>
  )
}

const WIDE = '(min-width: 960px)'

/** Pantalla de computadora o tablet en horizontal. */
function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(WIDE).matches)
  useEffect(() => {
    const media = window.matchMedia(WIDE)
    const onChange = () => setWide(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return wide
}

export default function AppShell() {
  const wide = useWide()
  const { user } = useAuth()
  // El cliente de prueba no tiene panel: la app instalada abre en /panel y lo lleva a su billetera.
  if (isDemoCustomer(user)) return <Navigate to="/cuenta" replace />
  return (
    <div className={`shell${wide ? ' shell-wide' : ''}`}>
      {wide && <Sidebar />}
      <div className="shell-main">
        {/* Las páginas se cargan al entrar: mientras, el menú se queda */}
        <Suspense fallback={<p className="center muted" style={{ paddingTop: 80 }}>Cargando…</p>}>
          <Outlet />
        </Suspense>
      </div>
    </div>
  )
}
