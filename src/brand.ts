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
  /** El texto junto al logo (si el logo no trae el nombre): «Rewards» por omisión. */
  logoText?: string
  /** Quien procesa los pagos y opera la red, si no es la misma marca (la app de un cliente de ClinPays). Su logo va en
   * brands/<id>/operator.svg. */
  operator?: string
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
    /** «icon»: un dibujo de brands/<id>/art/ (ver BRAND_ART). */
    steps: { title: string; text: string; icon?: ArtName }[]
    /** El título de la sección de industries: «Una solución para cada industria» si falta. */
    industriesTitle?: string
    industries: { name: string; text: string; icon?: ArtName }[]
    localTitle: string
    localText: string
    footer: string
    footerNote: string
  }
}

export const BRAND = data as Brand
export const BRAND_LOGO = logoUrl
export const BRAND_MARK = markUrl

/** Quien procesa los pagos y opera la red en el back office: «ClinPays», «Sula». */
export const OPERATOR = BRAND.operator ?? BRAND.name.replace(/\s*Rewards$/i, '')

const operatorLogos = import.meta.glob<string>('../brands/*/operator.svg', { eager: true, query: '?url', import: 'default' })
/** El logo de quien procesa los pagos: el suyo (operator.svg) o, si no hay, el de la marca. */
export const OPERATOR_LOGO: string | null =
  operatorLogos[`../brands/${BRAND.id}/operator.svg`] ?? (BRAND.logo === 'image' && !BRAND.operator ? logoUrl : null)

/** Los dibujos de la marca (brands/<id>/art/<nombre>.webp): si una marca los trae, la app los usa en lugar de sus
 * íconos de línea (la billetera del saldo, los accesos de inicio, los pasos de la página de inicio). */
export type ArtName =
  | 'wallet'
  | 'card'
  | 'bank'
  | 'user'
  | 'phone'
  | 'lock'
  | 'network'
  | 'docs'
  | 'store'
  | 'hq'
  | 'transfer'

const artFiles = import.meta.glob<string>('../brands/*/art/*.webp', { eager: true, query: '?url', import: 'default' })
const artPrefix = `../brands/${BRAND.id}/art/`
export const BRAND_ART: Partial<Record<ArtName, string>> = Object.fromEntries(
  Object.entries(artFiles)
    .filter(([path]) => path.startsWith(artPrefix))
    .map(([path, url]) => [path.slice(artPrefix.length, -'.webp'.length), url]),
)
