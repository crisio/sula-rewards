// La ruleta en SVG: una rebanada por premio (todas del mismo tamaño, en el orden que manda la API), con su color y su
// nombre. El indicador está arriba; para que se detenga en un premio, el que la usa gira `rotation` grados.
import type { TransitionEvent } from 'react'

export interface WheelSlice {
  label: string
  color: string
}

const R = 100

/** Texto blanco o casi negro, el que contraste más con el color de la rebanada. */
export function inkOn(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return '#ffffff'
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1].slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return (lum + 0.05) / 0.05 > 1.05 / (lum + 0.05) ? '#111111' : '#ffffff'
}

const point = (deg: number, r = R) => {
  const rad = (deg * Math.PI) / 180
  return `${(r * Math.sin(rad)).toFixed(2)},${(-r * Math.cos(rad)).toFixed(2)}`
}

// Largo útil del texto: del borde (menos 9) hasta el centro (más el botón de en medio).
const TEXT_SPACE = R - 9 - 22
// Ancho promedio de una letra en negrita (IBM Plex Sans), en «em».
const CHAR_EM = 0.62

/** Parte el nombre en 1 o 2 renglones y elige el tamaño de letra para que quepa en la rebanada. */
function fitLabel(label: string, count: number) {
  const base = count <= 4 ? 13 : count <= 6 ? 12 : count <= 8 ? 10.5 : 9
  const text = label.trim()
  let lines = [text]
  const words = text.split(/\s+/)
  if (words.length > 1 && text.length * CHAR_EM * base > TEXT_SPACE) {
    // El corte que deja los dos renglones más parejos.
    let best = 1
    for (let k = 1; k < words.length; k++) {
      const a = words.slice(0, k).join(' ').length
      const b = words.slice(k).join(' ').length
      const bestA = words.slice(0, best).join(' ').length
      const bestB = words.slice(best).join(' ').length
      if (Math.max(a, b) < Math.max(bestA, bestB)) best = k
    }
    lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')]
  }
  const longest = Math.max(...lines.map((l) => l.length))
  const size = Math.max(6.5, Math.min(base, TEXT_SPACE / (longest * CHAR_EM)))
  return { lines, size }
}

/** Grados (desde la posición actual) para que la rebanada `index` quede bajo el indicador después de varias vueltas. */
export function spinTo(current: number, index: number, count: number, turns = 5) {
  const slice = 360 / count
  const target = (((-index * slice) % 360) + 360) % 360
  const jitter = (Math.random() - 0.5) * slice * 0.6
  const delta = (((target - (current % 360)) % 360) + 360) % 360
  return current + turns * 360 + delta + jitter
}

export function Wheel({
  slices,
  rotation = 0,
  label,
  onSpinEnd,
}: {
  slices: WheelSlice[]
  rotation?: number
  /** Nombre accesible («Ruleta con: …»). */
  label?: string
  onSpinEnd?: () => void
}) {
  const n = Math.max(1, slices.length)
  const a = 360 / n
  const name = label ?? `Ruleta con: ${slices.map((s) => s.label).join(', ')}`
  return (
    <div className="wheel">
      <svg viewBox="-112 -118 224 230" role="img" aria-label={name}>
        <circle r={R + 6} fill="var(--ink)" />
        <g
          className="wheel-spin"
          style={{ transform: `rotate(${rotation}deg)` }}
          onTransitionEnd={(e: TransitionEvent<SVGGElement>) => {
            if (e.target === e.currentTarget) onSpinEnd?.()
          }}
        >
          {slices.map((s, i) => {
            const start = (i - 0.5) * a
            const end = (i + 0.5) * a
            const { lines, size } = fitLabel(s.label, n)
            // En la mitad izquierda (ya girada a donde va a parar) el texto se voltea para que no quede de cabeza.
            const screen = (((i * a + rotation) % 360) + 360) % 360
            const left = screen > 180.5 && screen < 359.5
            const gap = size * 1.1
            return (
              <g key={i}>
                {n === 1 ? (
                  <circle r={R} fill={s.color} />
                ) : (
                  <path d={`M0,0 L${point(start)} A${R},${R} 0 ${a > 180 ? 1 : 0} 1 ${point(end)} Z`} fill={s.color} stroke="var(--surface)" strokeWidth={1.5} strokeLinejoin="round" />
                )}
                <g transform={`rotate(${i * a + (left ? 90 : -90)})`}>
                  {lines.map((line, j) => (
                    <text
                      key={j}
                      x={left ? -(R - 9) : R - 9}
                      y={(j - (lines.length - 1) / 2) * gap}
                      textAnchor={left ? 'start' : 'end'}
                      dominantBaseline="central"
                      fontSize={size}
                      fill={inkOn(s.color)}
                      className="wheel-label"
                    >
                      {line}
                    </text>
                  ))}
                </g>
              </g>
            )
          })}
        </g>
        <circle r={15} fill="var(--surface)" stroke="var(--ink)" strokeWidth={3} />
        {/* Indicador arriba, fuera de lo que gira */}
        <path d="M-11,-116 L11,-116 L0,-92 Z" fill="var(--ink)" stroke="var(--surface)" strokeWidth={2} strokeLinejoin="round" />
      </svg>
    </div>
  )
}

export const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
