import type { DesignColumns } from './lib/cardDesign'
// La marca con la que se armó la web (brands/<id>/, elegida con VITE_BRAND al compilar; ver docs/marcas.md).
import data from '@brand/brand.json'
import logoUrl from '@brand/logo.svg'
import markUrl from '@brand/mark.svg'
import type { ProgramType } from './lib/types'

export interface Brand {
  id: string
  /** «Sula Rewards», «ClinPays Rewards». */
  name: string
  /** "mark": los cuatro puntos de Sula dibujados con los colores del tema; "image": el logo de la marca (logo.svg). */
  logo: 'mark' | 'image'
  logoSmall: string
  /** Muestra que es una demo (marca de un cliente que todavía no la usa). */
  demo: boolean
  /** La sección de la app de iPhone en la página de inicio. */
  appStore: boolean
  /** La billetera del cliente (/cuenta): saldo, puntos y niveles, QR para pagar en caja y estado de cuenta. */
  wallet?: boolean
  /** Al entrar, una cuenta sin negocios va directo a su billetera (/cuenta): la marca es sobre todo de clientes. Sin ella,
   * solo va a /cuenta si ya tiene tarjetas (si no, es un comercio nuevo que viene a crear su programa). */
  walletHome?: boolean
  landing: {
    heroBefore: string
    heroEm: string
    heroAfter: string
    lead: string
    cta: string
    demoCards: { type: ProgramType; businessName: string; label: string; value: string; color?: string }[]
    frontCard: { businessName: string; customerName: string; reward: string; color?: string; design?: DesignColumns }
    steps: { title: string; text: string }[]
    industries: { name: string; text: string }[]
    localTitle: string
    localText: string
    footer: string
    footerNote: string
  }
}

export const BRAND = data as Brand
export const BRAND_LOGO = logoUrl
export const BRAND_MARK = markUrl

/** Quien opera la red en el back office: «ClinPays», «Sula». */
export const OPERATOR = BRAND.name.replace(/\s*Rewards$/i, '')
