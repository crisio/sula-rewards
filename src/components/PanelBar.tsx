import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import Logo from './Logo'

/** Barra del panel del comercio: logo, regreso opcional y salir. */
export default function PanelBar({ back, title }: { back?: string; title?: string }) {
  const { signOut } = useAuth()
  return (
    // En computadora y tablet el logo y «Salir» están en el menú de la izquierda (AppShell): aquí solo queda el regreso.
    <header className={`topbar panelbar no-print${back ? '' : ' panelbar-home'}`}>
      {back ? (
        <Link to={back} className="btn btn-ghost" aria-label="Regresar">
          ‹ {title ?? 'Regresar'}
        </Link>
      ) : (
        <Logo to="/panel" />
      )}
      <button className="btn btn-ghost panelbar-exit" onClick={() => void signOut()}>
        Salir
      </button>
    </header>
  )
}
