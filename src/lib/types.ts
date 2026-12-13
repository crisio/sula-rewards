import type { CardDesign } from './cardDesign'

export type ProgramType = 'sellos' | 'puntos' | 'cashback' | 'giftcard'

export interface User {
  id: string
  email: string
  full_name: string | null
  /** Su celular (+504…), si lo agregó en su perfil. */
  phone?: string | null
}

export interface Business {
  id: string
  name: string
  slug: string
  category: string | null
  city: string
  programs?: number
  /** URL absoluta del logo (con ?v=), o null si no tiene. */
  logo_url?: string | null
  /** El logo horizontal (va arriba en el pase), o null. */
  wordmark_url?: string | null
}

export interface Program {
  id: string
  business_id: string
  type: ProgramType
  name: string
  color: string
  reward: string | null
  stamps_goal: number | null
  points_per_100: number | null
  reward_points: number | null
  cashback_bp: number | null
  active: number
  cards?: number
  // El diseño de la tarjeta (null = por defecto; ver src/lib/cardDesign.ts)
  text_color?: string | null
  stamp_icon?: string | null
  reward_icon?: string | null
  pattern?: string | null
  logo_text?: string | null
  member_label?: string | null
}

export interface ProgramDetail extends Program {
  business: Business
  stats: { cards: number; rewards_pending: number; balance_cents: number }
}

export interface Headline {
  label: string
  value: string
}

/** La tarjeta como la ve el cliente (GET /public/cards/:id). */
export interface CardView {
  id: string
  code: string
  customer_name: string
  stamps: number
  rewards: number
  points: number
  balance_cents: number
  created_at: string
  updated_at: number
  headline: Headline
  status: string
  program: Pick<Program, 'id' | 'type' | 'name' | 'color' | 'reward' | 'stamps_goal' | 'points_per_100' | 'reward_points' | 'cashback_bp'> & {
    design?: CardDesign
  }
  business: Pick<Business, 'name' | 'slug' | 'city' | 'category' | 'logo_url' | 'wordmark_url'>
  wallet: { apple: boolean; google: boolean }
}

export type MovementKind = 'alta' | 'sello' | 'compra' | 'canje' | 'uso' | 'recarga'

export interface Movement {
  id: string
  kind: MovementKind
  stamps: number
  rewards: number
  points: number
  cents: number
  purchase_cents: number | null
  created_at: string
}

/** La tarjeta vista desde caja (GET /cards/:id). */
export interface StaffCard extends CardView {
  phone: string
  email: string | null
  movements?: Movement[]
  result?: { kind: MovementKind; stamps: number; rewards: number; points: number; cents: number }
}

export interface CardRow {
  id: string
  code: string
  customer_name: string
  phone: string
  headline: Headline
  rewards: number
  updated_at: number
}

/** Promoción del negocio; la ven todos los clientes en «Explorar» de la app. */
export interface Promotion {
  id: string
  business_id: string
  title: string
  body: string | null
  /** AAAA-MM-DD, o null si no vence. */
  ends_on: string | null
  active: 0 | 1
  created_at: string
}

export interface PublicBusiness {
  name: string
  slug: string
  city: string
  category: string | null
  logo_url?: string | null
  wordmark_url?: string | null
  programs: CardView['program'][]
  /** Solo las vigentes. */
  promotions?: Pick<Promotion, 'id' | 'title' | 'body' | 'ends_on' | 'created_at'>[]
}

// ——— Demo abierta (solo marcas con DEMO_OPEN) ———

/** GET /demo/info: el negocio para unirse y una tarjeta de cliente de ejemplo. */
export interface DemoInfo {
  join_slug: string
  card_id: string
}

// ——— Tablero del comercio (GET /businesses/:id/dashboard) ———

export interface DashboardKpis {
  customers: number
  new_customers: number
  active_customers: number
  visits: number
  purchases_cents: number
  avg_ticket_cents: number
  rewards_redeemed: number
  balance_cents: number
  /** Fracción de 0 a 1. */
  repeat_rate: number
}

export interface Dashboard {
  days: number
  since: string
  kpis: DashboardKpis
  previous: DashboardKpis
  daily: { day: string; visits: number; new_customers: number; purchases_cents: number }[]
  by_program: { id: string; name: string; type: ProgramType; color: string; customers: number; visits: number; purchases_cents: number }[]
  top_customers: { card_id: string; name: string; program: string; visits: number; purchases_cents: number }[]
  /** 0 = domingo … 6 = sábado. */
  weekday: { weekday: number; visits: number }[]
}

// ——— Back office de la red (rutas /admin) ———

export interface AdminKpis {
  businesses: number
  active_businesses: number
  new_businesses: number
  customers: number
  new_customers: number
  visits: number
  purchases_cents: number
  rewards_redeemed: number
  promotions_active: number
  balance_cents: number
}

export interface AdminOverview {
  days: number
  kpis: AdminKpis
  previous: AdminKpis
  daily: { day: string; visits: number; new_customers: number; purchases_cents: number; active_businesses: number }[]
  by_category: { category: string | null; businesses: number; customers: number; visits: number; purchases_cents: number }[]
  by_city: { city: string | null; businesses: number; customers: number }[]
  by_program_type: { type: ProgramType; programs: number; customers: number; visits: number }[]
  top_businesses: { id: string; name: string; slug: string; category: string | null; city: string | null; customers: number; visits: number; purchases_cents: number; last_activity: string | null }[]
}

export interface AdminBusinessRow {
  id: string
  name: string
  slug: string
  category: string | null
  city: string | null
  owner_email: string
  created_at: string
  programs: number
  customers: number
  /** De los últimos 30 días. */
  visits: number
  purchases_cents: number
  last_activity: string | null
}

export interface AdminBusinessDetail {
  business: { id: string; name: string; slug: string; category: string | null; city: string | null; created_at: string; logo_url: string | null; owner_email: string }
  programs: { id: string; name: string; type: ProgramType; color: string; active: number; customers: number; visits: number; purchases_cents: number }[]
  promotions: { id: string; title: string; body: string | null; ends_on: string | null; active: number }[]
  movements: { id: string; kind: MovementKind; customer_name: string; program: string; stamps: number; points: number; cents: number; purchase_cents: number | null; created_at: string }[]
  daily: { day: string; visits: number; purchases_cents: number }[]
}

// ——— Ruleta y rifas ———

export type GameType = 'ruleta' | 'rifa'

export interface GamePrize {
  id: string
  label: string
  weight: number
  color: string
  losing: number | boolean
  position: number
}

export interface GameWinner {
  card_id: string
  customer_name: string
  phone: string
}

/** Un juego como lo ve el dueño (GET /businesses/:id/games). */
export interface Game {
  id: string
  type: GameType
  name: string
  prize: string | null
  draw_on: string | null
  active: number | boolean
  created_at: string
  drawn_at: string | null
  winner: GameWinner | null
  prizes: GamePrize[]
  stats: { plays: number; prizes_given: number; redeemed: number; tickets: number; participants: number }
}

/** POST /games/:id/draw */
export interface DrawResult {
  winner: GameWinner & { tickets: number }
  total_tickets: number
  participants: number
}

/** Un premio de ruleta como lo ve el cliente. */
export interface PublicPrize {
  id: string
  label: string
  color: string
  losing: number | boolean
}

/** GET /public/cards/:id/games */
export interface PublicGame {
  id: string
  type: GameType
  name: string
  prize: string | null
  draw_on: string | null
  prizes: PublicPrize[]
  spins?: number
  tickets?: number
  /** null = todavía no se sortea. */
  winner: boolean | null
}

/** POST /public/cards/:id/games/:gameId/spin */
export interface SpinResult {
  prize: PublicPrize
  index: number
  code: string | null
  spins: number
}

/** GET /cards/:id/prizes: premios de ruleta de la tarjeta sin canjear. */
export interface CardPrize {
  id: string
  game_name: string
  label: string
  code: string
  created_at: string
}

// ——— Billetera del cliente (solo marcas con `wallet` en brand.json; rutas /me/wallet) ———

export interface WalletLevel {
  /** Bronce, Plata, Oro o Platino. */
  name: string
  /** Los puntos ganados en total desde los que empieza. */
  min: number
  /** El siguiente nivel, o null en el más alto. */
  next: { name: string; min: number } | null
  /** De 0 a 1 hacia el siguiente nivel (1 en el más alto). */
  progress: number
}

/** `red`: un solo saldo para toda la red (ClinPays). `negocio`: el saldo es de cada negocio (Sula: se carga en caja). */
export type WalletScope = 'red' | 'negocio'

/** El saldo del cliente en un negocio (solo con `scope` = `negocio`). */
export interface WalletBusinessBalance {
  business: { id: string; name: string; slug: string; logo_url: string | null }
  balance_cents: number
}

/** GET /me/wallet. `scope`, `topup`, `transfer` y `balances` pueden faltar en una API vieja: entonces es como ClinPays. */
export interface WalletSummary {
  /** En `negocio`, la suma de `balances`. */
  balance_cents: number
  scope?: WalletScope
  /** `demo`: hay recarga de prueba. `caja`: solo se recarga en efectivo en caja. */
  topup?: 'demo' | 'caja'
  /** Si se puede enviar saldo a otro celular (solo en `red`). */
  transfer?: boolean
  /** En `negocio`, el saldo en cada negocio (el de más saldo primero); en `red`, vacío. */
  balances?: WalletBusinessBalance[]
  /** Los disponibles. */
  points: number
  /** Los ganados en total: deciden el nivel. */
  lifetime_points: number
  level: WalletLevel
  phone: string | null
}

export type WalletMovementKind = 'recarga' | 'pago' | 'envio' | 'recibido' | 'giftcard'

/** GET /me/wallet/movements: `cents` y `points` llevan signo (+ entra, − sale). */
export interface WalletMovement {
  id: string
  kind: WalletMovementKind
  cents: number
  points: number
  business: { name: string; slug: string } | null
  /** Quien envió o recibió (transferencias). */
  counterpart: string | null
  note: string | null
  created_at: string
}

/** POST /me/wallet/topup */
export interface TopUpResult {
  balance_cents: number
  points: number
  points_earned: number
  movement: WalletMovement
}

/** POST /me/wallet/pay-code: el código del QR para pagar en caja (vale 30 s). */
export interface PayCode {
  code: string
  expires_at: string
}

/** POST /me/wallet/giftcard: el saldo que pasó a una gift card. */
export interface GiftCardLoadResult {
  balance_cents: number
  loaded_cents: number
  card: CardView
}

/** POST /me/wallet/transfer */
export interface TransferResult {
  balance_cents: number
  to: { name: string }
}

/** POST /businesses/:id/wallet/lookup: quién está pagando, desde caja. */
export interface WalletLookup {
  customer: { name: string }
  /** Su saldo para pagar aquí (en `negocio`, el de este negocio). */
  balance_cents: number
  scope?: WalletScope
  level: { name: string }
}

/** POST /businesses/:id/wallet/charge */
export interface WalletChargeResult {
  charged_cents: number
  balance_cents: number
  points_earned: number
  customer: { name: string }
  card: StaffCard | null
  /** «+1 sello (5 de 8)», «+40 puntos», «+L 15.00 de cashback», o null. */
  loyalty: string | null
}

/** POST /businesses/:id/wallet/topup: recarga en efectivo en caja. */
export interface WalletCashTopUpResult {
  loaded_cents: number
  /** Su saldo nuevo aquí. */
  balance_cents: number
  points_earned: number
  customer: { name: string }
  movement: WalletMovement
}

/** GET /public/promotions: las promociones vigentes de la red, con su negocio. */
export interface NetworkPromotion {
  id: string
  title: string
  body: string | null
  ends_on: string | null
  created_at: string
  business: { name: string; slug: string; category: string | null; city: string | null; logo_url: string | null }
}

/** GET /public/businesses: los comercios de la red con programas abiertos. */
export interface NetworkBusiness {
  name: string
  slug: string
  category: string | null
  city: string | null
  programs: number
  logo_url: string | null
}
