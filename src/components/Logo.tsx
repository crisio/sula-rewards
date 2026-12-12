import { Link } from 'react-router-dom'
import { BRAND, BRAND_LOGO, BRAND_MARK } from '../brand'

/** Cuatro puntos, uno por tipo de programa: sellos, puntos, cashback y gift cards. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" style={{ fill: 'var(--ink)' }} />
      <circle cx="22" cy="22" r="9" style={{ fill: 'var(--sellos)' }} />
      <circle cx="42" cy="22" r="9" style={{ fill: 'var(--puntos)' }} />
      <circle cx="22" cy="42" r="9" style={{ fill: 'var(--cashback)' }} />
      <circle cx="42" cy="42" r="9" style={{ fill: 'var(--bg)' }} />
    </svg>
  )
}

/** El símbolo de la marca: los cuatro puntos de Sula o el isotipo de la marca (brands/<id>/mark.svg). */
export function BrandMark({ size = 32 }: { size?: number }) {
  if (BRAND.logo === 'mark') return <LogoMark size={size} />
  return <img src={BRAND_MARK} width={size} height={size} alt="" aria-hidden="true" style={{ display: 'block' }} />
}

export default function Logo({ to = '/' }: { to?: string }) {
  if (BRAND.logo === 'image') {
    return (
      <Link to={to} className="logo" aria-label={`${BRAND.name}, inicio`}>
        <img src={BRAND_LOGO} alt="" />
        <span>
          <span className="logo-rewards">{BRAND.logoText ?? 'Rewards'}</span>
          <small>{BRAND.logoSmall}</small>
        </span>
      </Link>
    )
  }
  return (
    <Link to={to} className="logo" aria-label={`${BRAND.name}, inicio`}>
      <LogoMark />
      <span>
        {BRAND.name}
        <small>{BRAND.logoSmall}</small>
      </span>
    </Link>
  )
}
