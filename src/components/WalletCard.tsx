import { useState, type CSSProperties } from 'react'
import type { Headline, ProgramType } from '../lib/types'
import { cardDesign, mix, STAMP_ICONS, svgPath, type CardDesign } from '../lib/cardDesign'
import { TypeIcon } from './Icons'

export interface WalletCardProps {
  type: ProgramType
  color: string
  businessName: string
  headline: Headline
  customerName?: string
  reward?: string | null
  /** Solo sellos: cuántos lleva, la meta y si ya ganó el premio. */
  stamps?: number
  stampsGoal?: number | null
  rewards?: number
  /** Solo puntos: los que lleva y los del premio (para «Faltan N puntos»). */
  points?: number
  rewardPoints?: number | null
  /** En la pila del Wallet solo se ve la parte de arriba. */
  compact?: boolean
  /** El logo del negocio; sin logo (o si no carga) va el ícono del programa. */
  logoUrl?: string | null
  /** El logo horizontal (como «ITALO»): va en lugar del logo cuadrado y del nombre. */
  wordmarkUrl?: string | null
  /** El diseño del comercio (colores, íconos, fondo y textos). Sin él, el diseño por defecto. */
  design?: CardDesign | null
}

// La tira mide como la del pase de Apple Wallet (375×144 puntos) y los sellos se acomodan igual (api/src/images.ts).
const W = 375
const H = 144

// Los sellos van a todo lo ancho, en las filas (1 a 3) que los dejen más grandes (máximo 56 puntos).
function stampLayout(goal: number) {
  const margin = 14
  const gap = 8
  const areaW = W - 2 * margin
  const areaH = H - 2 * margin
  const layouts = [1, 2, 3].map((rows) => {
    const perRow = Math.ceil(goal / rows)
    return { rows, perRow, d: Math.floor(Math.min((areaW - (perRow - 1) * gap) / perRow, (areaH - (rows - 1) * gap) / rows, 56)) }
  })
  const { rows, perRow, d } = layouts.reduce((a, b) => (b.d > a.d ? b : a))
  const left = margin + (areaW - (perRow * d + (perRow - 1) * gap)) / 2
  const top = (H - (rows * d + (rows - 1) * gap)) / 2
  return Array.from({ length: goal }, (_, i) => ({ x: left + (i % perRow) * (d + gap), y: top + Math.floor(i / perRow) * (d + gap), d }))
}

/** Un ícono de trazo (caja de 24) dentro de un círculo de 24: ocupa el 54 %, con trazo de 2. */
function StampIcon({ id, color, opacity = 1 }: { id: string; color: string; opacity?: number }) {
  return (
    <g transform="translate(12 12) scale(0.54) translate(-12 -12)" fill="none" stroke={color} strokeOpacity={opacity} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {(STAMP_ICONS[id] ?? STAMP_ICONS.check).paths.map((path, i) => (
        <path key={i} d={svgPath(path)} />
      ))}
    </g>
  )
}

/** Un sello: vacío (círculo claro con borde punteado), lleno (del color del texto) o el del premio (el último). */
export function Stamp({ x, y, d, kind, design, background, light }: { x: number; y: number; d: number; kind: 'empty' | 'full' | 'reward' | 'reward-full'; design: CardDesign; background: string; light: string }) {
  const k = d / 24
  const ringR = 12 - 2 / k
  const dashes = Math.max(10, Math.round((2 * Math.PI * ringR * k) / 5))
  const period = (2 * Math.PI * ringR) / dashes
  const reward = kind === 'reward' || kind === 'reward-full'
  const icon = reward ? design.rewardIcon : design.stampIcon
  const ink = design.textColor
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      {kind === 'full' || kind === 'reward-full' ? (
        <>
          <circle cx={12} cy={12} r={12} fill={ink} />
          <StampIcon id={icon} color={background} />
        </>
      ) : (
        <>
          <circle cx={12} cy={12} r={12} fill={light} />
          <circle
            cx={12}
            cy={12}
            r={ringR}
            fill="none"
            stroke={ink}
            strokeOpacity={reward ? 0.7 : 0.45}
            strokeWidth={1.6 / k}
            strokeDasharray={reward ? undefined : `${period * 0.55} ${period * 0.45}`}
          />
          <StampIcon id={icon} color={ink} opacity={reward ? 0.8 : 0.5} />
        </>
      )}
    </g>
  )
}

/** El dibujo suave del fondo de la tira (del color del texto, poco visible). */
export function Pattern({ id, kind, ink }: { id: string; kind: string; ink: string }) {
  const centers = [
    [9, 9],
    [27, 9],
    [0, 27],
    [18, 27],
    [36, 27],
  ]
  return (
    <defs>
      {kind === 'rayas' ? (
        <pattern id={id} width={9 / Math.SQRT2} height={10} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width={1.2} height={10} fill={ink} fillOpacity={0.13} />
        </pattern>
      ) : (
        <pattern id={id} width={36} height={36} patternUnits="userSpaceOnUse">
          {centers.map(([cx, cy]) =>
            kind === 'puntos' ? (
              <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={1.4} fill={ink} fillOpacity={0.13} />
            ) : (
              <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={3.2} fill="none" stroke={ink} strokeOpacity={0.13} strokeWidth={1.2} />
            ),
          )}
        </pattern>
      )}
    </defs>
  )
}

let patternSeq = 0

/** La tarjeta como se ve en Apple Wallet o Google Wallet, con el diseño del comercio. */
export default function WalletCard(props: WalletCardProps) {
  const { type, color, businessName, headline, customerName, reward, stamps = 0, stampsGoal, rewards = 0, points, rewardPoints, compact, logoUrl, wordmarkUrl } = props
  const design = props.design ?? cardDesign({ color })
  const [brokenLogo, setBrokenLogo] = useState<string | null>(null)
  const [patternId] = useState(() => `wpat-${++patternSeq}`)
  const goal = type === 'sellos' ? (stampsGoal ?? 0) : 0
  const ink = design.textColor
  // El círculo vacío: casi blanco con texto oscuro, apenas más claro que el fondo con texto blanco (como en el pase).
  const darkText = luminanceOf(ink) < luminanceOf(color)
  const light = mix(color, '#ffffff', darkText ? 0.82 : 0.14)

  // Lo mismo que el pase: «SELLOS 1 de 5», el número grande y «Para tu premio: faltan N».
  const header = type === 'sellos' ? { label: 'SELLOS', value: `${stamps} de ${goal}` } : type === 'puntos' ? headline : { label: 'SALDO', value: headline.value }
  const big = type === 'sellos' ? { value: header.value, label: 'sellos' } : type === 'puntos' ? { value: headline.value, label: 'puntos' } : { value: headline.value, label: headline.label.toLowerCase() }
  let goalText: { label: string; value: string } | null = null
  if (type === 'sellos' && customerName !== undefined) goalText = { label: 'Para tu premio', value: rewards > 0 ? '¡Ya lo ganaste!' : `Faltan ${goal - stamps}` }
  else if (type === 'puntos' && points !== undefined && rewardPoints) {
    const left = rewardPoints - points
    goalText = { label: 'Para tu premio', value: left <= 0 ? '¡Ya puedes canjear!' : `Faltan ${left.toLocaleString('en-US')} ${left === 1 ? 'punto' : 'puntos'}` }
  } else if (reward) goalText = { label: 'Premio', value: reward }

  const logoText = design.logoText ?? (wordmarkUrl && wordmarkUrl !== brokenLogo ? '' : businessName)
  const hasWordmark = Boolean(wordmarkUrl && wordmarkUrl !== brokenLogo)
  const style = { '--card': color, '--card-ink': ink, '--label': mix(ink, color, 0.28) } as CSSProperties

  return (
    <div className={`wcard${compact ? ' compact' : ''}`} style={style} role="img" aria-label={`${businessName}: ${header.label} ${header.value}`}>
      <div className="wcard-head">
        <div className="wcard-brand">
          {hasWordmark ? (
            <img className="wcard-wordmark" src={wordmarkUrl!} alt={businessName} onError={() => setBrokenLogo(wordmarkUrl!)} />
          ) : (
            <span className="wcard-icon">
              {logoUrl && logoUrl !== brokenLogo ? <img src={logoUrl} alt="" onError={() => setBrokenLogo(logoUrl)} /> : <TypeIcon type={type} />}
            </span>
          )}
          {logoText && <span className="wcard-logotext">{logoText}</span>}
        </div>
        <div>
          <div className="wcard-label" style={{ textAlign: 'right' }}>
            {header.label}
          </div>
          <div className="wcard-value">{header.value}</div>
        </div>
      </div>
      {!compact && (
        <div className={`wcard-strip${goal > 0 || design.pattern !== 'liso' ? '' : ' plain'}`}>
          {(goal > 0 || design.pattern !== 'liso') && (
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
              {design.pattern !== 'liso' && (
                <>
                  <Pattern id={patternId} kind={design.pattern} ink={ink} />
                  <rect width={W} height={H} fill={`url(#${patternId})`} />
                </>
              )}
              {stampLayout(goal).map((slot, i) => {
                const last = i === goal - 1
                // El regalo se llena solo con la tarjeta completa (el premio pendiente lo dice el texto de abajo).
                const kind = last ? (stamps >= goal ? 'reward-full' : 'reward') : i < stamps ? 'full' : 'empty'
                return <Stamp key={i} {...slot} kind={kind} design={design} background={color} light={light} />
              })}
            </svg>
          )}
          {/* El número grande solo sin sellos (puntos, saldo): con sellos va arriba, como en el pase de Wallet */}
          {goal === 0 && (
            <div className="wcard-big">
              <span>{big.value}</span>
              <span className="wcard-label">{big.label}</span>
            </div>
          )}
        </div>
      )}
      {!compact && (customerName || goalText) && (
        <div className="wcard-foot">
          <div>
            {customerName && (
              <>
                <span className="wcard-label">{design.memberLabel}</span>
                <strong>{customerName.split(' ')[0] || customerName}</strong>
              </>
            )}
          </div>
          <div>
            {goalText && (
              <>
                <span className="wcard-label">{goalText.label}</span>
                <strong>{goalText.value}</strong>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function luminanceOf(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** El color de los círculos vacíos: casi blanco con texto oscuro, apenas más claro que el fondo con texto blanco. */
export const lightStamp = (color: string, design: CardDesign) => mix(color, '#ffffff', luminanceOf(design.textColor) < luminanceOf(color) ? 0.82 : 0.14)
