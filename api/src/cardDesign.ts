// El diseño de la tarjeta: los íconos de los sellos y del premio, los fondos y el color del texto. Sin dependencias:
// lo usan la API (el pase de Apple Wallet, src/images.ts) y la web (src/components/WalletCard.tsx), así se ven igual.

export type Point = readonly [number, number]
export type Path = readonly Point[]

/** Puntos de un arco de círculo (grados, con y hacia abajo como en SVG). */
export const arc = (cx: number, cy: number, r: number, from: number, to: number, steps = 12): [number, number][] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
  })

const circle = (cx: number, cy: number, r: number, steps = 24) => arc(cx, cy, r, 0, 360, steps)
const mirror = (path: Path): Path => path.map(([x, y]) => [24 - x, y])

const GIFT_BOW: Path = [[12, 8], [10.6, 6], [8.5, 5.3], [6.6, 5.8], [6, 7], [6.8, 7.8], [9, 8], [12, 8]]
const GIFT: Path[] = [
  [[5, 8], [19, 8], ...arc(19, 10, 2, -90, 0, 4), [21, 19], ...arc(19, 19, 2, 0, 90, 4), [5, 21], ...arc(5, 19, 2, 90, 180, 4), [3, 10], ...arc(5, 10, 2, 180, 270, 4)],
  [[12, 8], [12, 21]],
  [[3, 12], [21, 12]],
  GIFT_BOW,
  mirror(GIFT_BOW),
]

/**
 * Los íconos, como trazos de 2 de grueso en una caja de 24 (como los íconos de línea de la web). El orden es el de
 * la lista del panel.
 */
export const STAMP_ICONS: Record<string, { label: string; paths: Path[] }> = {
  check: { label: 'Palomita', paths: [[[5, 12.5], [9.5, 17], [19, 7.5]]] },
  cafe: {
    label: 'Café',
    paths: [
      [[4, 8], [16, 8], [16, 13], ...arc(11, 13, 5, 0, 90), [9, 18], ...arc(9, 13, 5, 90, 180), [4, 8]],
      [[16, 10], [17.5, 10], ...arc(17.5, 12.5, 2.5, -90, 90), [16, 15]],
      [[7, 3], [7, 5]],
      [[11, 3], [11, 5]],
      [[3, 21], [19, 21]],
    ],
  },
  helado: {
    label: 'Helado',
    paths: [
      [[7.4, 10.5], ...arc(12, 8.5, 4.8, 155, 385, 16)],
      [[7, 10.5], [17, 10.5]],
      [[7.6, 10.5], [12, 21.5], [16.4, 10.5]],
      [[9.4, 14.5], [14.6, 14.5]],
    ],
  },
  pizza: {
    label: 'Pizza',
    paths: [
      [[3.5, 6.5], [20.5, 6.5], [12, 21.5], [3.5, 6.5]],
      [...arc(12, 18, 16, 236, 304, 8)],
      circle(9.5, 10, 1.4, 10),
      circle(14.5, 9.6, 1.4, 10),
      circle(12, 14.6, 1.4, 10),
    ],
  },
  hamburguesa: {
    label: 'Hamburguesa',
    paths: [
      [[4, 11], ...arc(12, 11, 8, 180, 360, 16), [4, 11]],
      [[3.5, 14.5], [20.5, 14.5]],
      [[4.5, 17.5], [19.5, 17.5], [18.5, 20.5], [5.5, 20.5], [4.5, 17.5]],
      [[9, 7], [9.8, 7.6]],
      [[14, 7], [14.8, 7.6]],
    ],
  },
  taco: {
    label: 'Baleada / taco',
    paths: [
      [[3.5, 16], ...arc(12, 16, 8.5, 180, 360, 16), [3.5, 16]],
      [...arc(12, 16, 5.5, 200, 340, 10)],
      [[3.5, 16], [20.5, 16]],
    ],
  },
  pan: {
    label: 'Pan',
    paths: [
      [[5, 20], [5, 12], ...arc(12, 12, 7, 180, 360, 14), [19, 20], [5, 20]],
      [[9, 8.5], [10, 11.5]],
      [[12, 7.5], [13, 10.5]],
      [[15, 8.5], [16, 11.5]],
    ],
  },
  bebida: {
    label: 'Bebida',
    paths: [
      [[6, 8], [18, 8], [16.5, 21], [7.5, 21], [6, 8]],
      [[5, 8], [19, 8]],
      [[12, 8], [14, 3], [17.5, 3]],
      [[6.8, 13], [17.2, 13]],
    ],
  },
  cerveza: {
    label: 'Cerveza',
    paths: [
      [[5, 7], [15, 7], [15, 20], [5, 20], [5, 7]],
      [[15, 10], [18.5, 10], [18.5, 16.5], [15, 16.5]],
      [[8.5, 10.5], [8.5, 16.5]],
      [[11.5, 10.5], [11.5, 16.5]],
      [[4.5, 7], ...arc(7.5, 6, 2.5, 180, 300, 6), ...arc(12, 5.5, 3, 210, 330, 6), [15.5, 7]],
    ],
  },
  tijeras: {
    label: 'Tijeras',
    paths: [circle(7, 17.5, 3), circle(17, 17.5, 3), [[9.2, 15.4], [19, 4]], [[14.8, 15.4], [5, 4]]],
  },
  estrella: {
    label: 'Estrella',
    paths: [[[12, 3], [14.7, 8.6], [20.8, 9.5], [16.4, 13.8], [17.4, 19.9], [12, 17], [6.6, 19.9], [7.6, 13.8], [3.2, 9.5], [9.3, 8.6], [12, 3]]],
  },
  corazon: {
    label: 'Corazón',
    paths: [[[12, 20.5], [5.2, 13.4], ...arc(8.3, 9.2, 4.3, 135, 315, 10), [12, 7.4], ...arc(15.7, 9.2, 4.3, 225, 405, 10), [12, 20.5]]],
  },
  huella: {
    label: 'Mascotas',
    paths: [circle(12, 16, 3.8), circle(6, 10.5, 1.8, 12), circle(9.6, 6.4, 1.8, 12), circle(14.4, 6.4, 1.8, 12), circle(18, 10.5, 1.8, 12)],
  },
  pesa: {
    label: 'Gimnasio',
    paths: [[[7, 12], [17, 12]], [[4, 9], [4, 15]], [[7, 6.5], [7, 17.5]], [[17, 6.5], [17, 17.5]], [[20, 9], [20, 15]]],
  },
  pastilla: {
    label: 'Farmacia',
    paths: [[[8, 8], [16, 8], ...arc(16, 12, 4, -90, 90, 10), [8, 16], ...arc(8, 12, 4, 90, 270, 10)], [[12, 8], [12, 16]]],
  },
  bolsa: {
    label: 'Compras',
    paths: [[[5, 8], [19, 8], [18, 21], [6, 21], [5, 8]], [...arc(12, 8, 3.5, 180, 360, 10)]],
  },
  gota: {
    label: 'Lavandería',
    paths: [[[12, 3], [16.8, 11.7], ...arc(12, 14.5, 5.5, -30, 210, 16), [12, 3]]],
  },
  corona: {
    label: 'Corona',
    paths: [[[4, 18], [4, 8], [8.5, 12], [12, 6], [15.5, 12], [20, 8], [20, 18], [4, 18]], [[4, 21], [20, 21]]],
  },
  regalo: { label: 'Regalo', paths: GIFT },
}

export const DEFAULT_STAMP_ICON = 'check'
export const DEFAULT_REWARD_ICON = 'regalo'

/** Los fondos de la tarjeta (un dibujo suave, del color del texto con poca opacidad). */
export const PATTERNS: Record<string, string> = {
  liso: 'Liso',
  circulos: 'Círculos',
  puntos: 'Puntos',
  rayas: 'Rayas',
}

/** El diseño completo con sus valores por defecto. */
export interface CardDesign {
  textColor: string
  stampIcon: string
  rewardIcon: string
  pattern: string
  logoText: string | null
  memberLabel: string
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

/** Luminancia relativa (WCAG) de un color #rrggbb. */
export function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export const DARK_TEXT = '#1d1b26'
export const LIGHT_TEXT = '#ffffff'

/** El texto que se lee mejor sobre ese fondo: oscuro en fondos claros (como el verde de ITALO), blanco en los oscuros. */
export function autoTextColor(background: string) {
  const l = luminance(background)
  const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  return contrast(l, luminance(DARK_TEXT)) >= contrast(l, luminance(LIGHT_TEXT)) ? DARK_TEXT : LIGHT_TEXT
}

/** Mezcla dos colores #rrggbb (t = 0 → a, t = 1 → b). */
export function mix(a: string, b: string, t: number) {
  const [ar, ag, ab] = rgb(a)
  const [br, bg, bb] = rgb(b)
  const hex = (v: number) =>
    Math.round(v * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${hex(ar + (br - ar) * t)}${hex(ag + (bg - ag) * t)}${hex(ab + (bb - ab) * t)}`
}

type DesignColumns = {
  color: string
  text_color?: string | null
  stamp_icon?: string | null
  reward_icon?: string | null
  pattern?: string | null
  logo_text?: string | null
  member_label?: string | null
}

/** El diseño de un programa con lo que falte en sus valores por defecto. */
export function cardDesign(program: DesignColumns): CardDesign {
  return {
    textColor: program.text_color || autoTextColor(program.color),
    stampIcon: program.stamp_icon && STAMP_ICONS[program.stamp_icon] ? program.stamp_icon : DEFAULT_STAMP_ICON,
    rewardIcon: program.reward_icon && STAMP_ICONS[program.reward_icon] ? program.reward_icon : DEFAULT_REWARD_ICON,
    pattern: program.pattern && PATTERNS[program.pattern] ? program.pattern : 'liso',
    logoText: program.logo_text ?? null,
    memberLabel: program.member_label || 'Cliente',
  }
}

/**
 * Cuánto espacio (en puntos, de 375) deja la tira a la izquierda para el número grande («1 de 5»): más si la meta
 * tiene dos cifras («10 de 10»).
 */
export const stripReserve = (goal: number) => (goal >= 10 ? 168 : 128)

/** Un trazo del ícono como `d` de SVG (para la web). */
export const svgPath = (path: Path) => path.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ')
