// El diseño de la tarjeta es el mismo código que usa la API para el pase de Apple Wallet (api/src/cardDesign.ts):
// así la tarjeta de la web y la del Wallet se ven igual.
import { cardDesign, type CardDesign } from '../../api/src/cardDesign'

export * from '../../api/src/cardDesign'

/** Las columnas del diseño como las guarda la API (null = el valor por defecto). */
export interface DesignColumns {
  text_color?: string | null
  stamp_icon?: string | null
  reward_icon?: string | null
  pattern?: string | null
  logo_text?: string | null
  member_label?: string | null
}

/** El diseño ya resuelto de un programa (con sus valores por defecto). */
export const designOf = (program: { color: string; design?: CardDesign } & DesignColumns): CardDesign => program.design ?? cardDesign(program)
