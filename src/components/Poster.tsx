// El cartel para el mostrador (Panel → Imprimir cartel): una hoja carta o A4 con el diseño de la tarjeta del programa
// (su color, el dibujo del fondo y la fila de sellos con sus íconos). El QR va sobre blanco para que se escanee bien.
// Imprime los colores aunque el navegador tenga apagado «Imprimir fondos» (print-color-adjust en src/styles.css).
import type { CSSProperties } from 'react'
import { cardDesign, mix } from '../lib/cardDesign'
import { DEFAULT_COLOR } from '../lib/format'
import type { Business, Program } from '../lib/types'
import { TypeIcon } from './Icons'
import { BrandMark } from './Logo'
import Qr from './Qr'
import { lightStamp, Pattern, Stamp } from './WalletCard'
import { BRAND } from '../brand'

/** La oferta en una línea, del programa del cartel. */
function offerOf(p: Program | null) {
  switch (p?.type) {
    case 'sellos':
      return `Junta ${p.stamps_goal} sellos y te llevas ${p.reward}`
    case 'puntos':
      return `Junta puntos en cada compra y canjéalos por ${p.reward}`
    case 'cashback':
      return `Te regresamos el ${(p.cashback_bp ?? 0) / 100} % de cada compra`
    default:
      return 'Únete y gana premios en cada visita'
  }
}

export default function Poster({ business, programs, url }: { business: Business; programs: Program[] | null; url: string }) {
  // El primer programa abierto (las gift cards se venden en caja).
  const program = programs?.find((p) => p.active && p.type !== 'giftcard') ?? null
  const color = program?.color ?? DEFAULT_COLOR.sellos
  const design = cardDesign(program ?? { color })
  const ink = design.textColor
  const goal = program?.type === 'sellos' ? Math.min(program.stamps_goal ?? 0, 12) : 0
  const style = { '--card': color, '--card-ink': ink, '--label': mix(ink, color, 0.28) } as CSSProperties

  return (
    <div className="poster" style={style} aria-hidden="true">
      {/* El dibujo del fondo, a la escala de la tarjeta */}
      <svg className="poster-bg" viewBox="0 0 375 500" preserveAspectRatio="xMidYMid slice">
        {design.pattern !== 'liso' && (
          <>
            <Pattern id="poster-pattern" kind={design.pattern} ink={ink} />
            <rect width="375" height="500" fill="url(#poster-pattern)" />
          </>
        )}
      </svg>

      <div className="poster-head">
        {business.wordmark_url ? (
          <img className="poster-wordmark" src={business.wordmark_url} alt="" />
        ) : (
          <span className="poster-logo">{business.logo_url ? <img src={business.logo_url} alt="" /> : <TypeIcon type={program?.type ?? 'sellos'} size={40} />}</span>
        )}
        <h1 className="poster-name">{business.name}</h1>
        <p className="poster-lead">{offerOf(program)}</p>
      </div>

      {goal > 0 && (
        <svg className="poster-stamps" viewBox={`0 0 ${goal * 30 - 4} 26`} aria-hidden="true">
          {Array.from({ length: goal }, (_, i) => (
            <Stamp key={i} x={i * 30} y={0} d={26} kind={i === goal - 1 ? 'reward' : 'empty'} design={design} background={color} light={lightStamp(color, design)} />
          ))}
        </svg>
      )}

      <div className="poster-qr">
        <Qr value={url} alt="" size={800} />
        <span>Escanea para unirte</span>
      </div>

      <ol className="poster-steps">
        <li>Escanea el código con la cámara</li>
        <li>Pon tu nombre y tu celular</li>
        <li>Guarda tu tarjeta en el Wallet</li>
      </ol>

      <div className="poster-foot">
        <span className="poster-url">{url.replace(/^https?:\/\//, '')}</span>
        <span className="poster-brand">
          <BrandMark size={22} />
          {BRAND.name}
        </span>
      </div>
    </div>
  )
}
