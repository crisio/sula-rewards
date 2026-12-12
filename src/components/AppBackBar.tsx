// La barra de regreso de las pantallas públicas (unirse a un programa, la tarjeta) cuando se abren desde la app del
// cliente de ClinPays: «‹ Regresar» bien visible y la marca, aunque sea en chico.
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { BRAND, BRAND_LOGO } from '../brand'

export function BrandTag() {
  return (
    <span className="rx-brandtag" aria-label={BRAND.name}>
      {BRAND.logo === 'image' ? <img src={BRAND_LOGO} alt="" /> : null}
      <span>{BRAND.logo === 'image' ? (BRAND.logoText ?? 'Rewards') : BRAND.name}</span>
    </span>
  )
}

export default function AppBackBar() {
  const { user } = useAuth()
  const navigate = useNavigate()
  if (!BRAND.walletHome || !user) return null
  return (
    <header className="app-backbar no-print">
      <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/cuenta'))}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 5-7 7 7 7" />
        </svg>
        Regresar
      </button>
      <BrandTag />
      <span aria-hidden="true" />
    </header>
  )
}
