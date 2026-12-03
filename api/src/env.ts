export interface Env {
  DB: D1Database
  /** Nombre de la marca en los correos («Sula Rewards», «ClinPays Rewards»). Sin él, Sula Rewards. */
  APP_NAME?: string
  APP_URL: string
  /** "true" en las marcas de demostración: POST /demo/seed carga comercios de ejemplo (src/demo.ts). */
  DEMO_SEED?: string
  /**
   * "true" solo en ClinPays Rewards: demo abierta sin registrarse (POST /demo/session, GET /demo/info, POST /demo/reset
   * en src/demoOpen.ts) con la cuenta compartida DEMO_EMAIL, que además entra al back office (src/admin.ts).
   */
  DEMO_OPEN?: string
  /**
   * "true" en Sula Rewards y en ClinPays Rewards: la billetera del cliente (src/billetera.ts) con saldo, puntos, niveles
   * y el QR para pagar y recargar en caja. Sin ella esas rutas responden 404.
   */
  WALLET_ENABLED?: string
  /**
   * Dónde vale el saldo de la billetera: "negocio" (Sula Rewards), el de cada negocio, cargado en efectivo en su caja y
   * que solo se usa ahí; sin ella (o "red", ClinPays), un solo saldo para toda la red y transferencias.
   */
  WALLET_SCOPE?: string
  /** "true" solo en ClinPays Rewards: la recarga de prueba (POST /me/wallet/topup, método «demo»). */
  WALLET_DEMO_TOPUP?: string
  /** Correos de los operadores del back office (src/admin.ts), separados por comas. */
  ADMIN_EMAILS?: string
  /** Asistente de Claude en la app (src/assistant.ts) y MCP (src/mcp.ts). Sin la llave, el asistente no aparece. */
  ANTHROPIC_API_KEY?: string
  /** Solo en llamadas internas (src/internal.ts): el usuario «como» quien llama el asistente o el MCP. */
  INTERNAL_USER?: User
  ALLOWED_ORIGINS: string
  EMAIL_MODE: 'resend' | 'smtp' | 'log'
  EMAIL_FROM: string
  // Secretos
  AUTH_SECRET: string
  RESEND_API_KEY?: string
  GMAIL_USER?: string
  GMAIL_APP_PASSWORD?: string
  /** Entrar con Apple: los «aud» aceptados (el Bundle ID de la app; separados por comas). */
  APPLE_SIGNIN_AUDIENCES?: string
  /** Llave de «Sign in with Apple» (.p8, PEM) y su Key ID: para revocar el acceso al borrar la cuenta. */
  APPLE_SIGNIN_KEY?: string
  APPLE_SIGNIN_KEY_ID?: string
  /** Entrar con Google: los client ID de OAuth (el de iOS lo lee la app en /auth/config). */
  GOOGLE_IOS_CLIENT_ID?: string
  GOOGLE_WEB_CLIENT_ID?: string
  /** A dónde llegan los reportes de promociones (opcional). */
  REPORTS_EMAIL?: string
  /** Cuenta para la revisión de la App Store: ese correo entra con REVIEW_CODE (6 dígitos) y no se le manda correo. */
  REVIEW_EMAIL?: string
  REVIEW_CODE?: string
  /** Apple Wallet (ver docs/wallet.md): el Pass Type ID y el Team ID van en vars; el certificado y su llave, como secretos (PEM). */
  APPLE_PASS_TYPE_ID?: string
  APPLE_TEAM_ID?: string
  /**
   * Avisos push de Apple Wallet (src/apns.ts): el certificado del pase subido a Cloudflare como certificado de cliente
   * (lo pone el despliegue), o una llave de APNs (.p8) con su Key ID.
   */
  APNS_CERT?: Fetcher
  APNS_KEY?: string
  APNS_KEY_ID?: string
  APPLE_PASS_CERT?: string
  APPLE_PASS_KEY?: string
  /** Certificado intermedio de Apple (WWDR G4), PEM. */
  APPLE_WWDR_CERT?: string
  /** Google Wallet (ver docs/wallet.md): el emisor va en vars; la cuenta de servicio, como secretos. */
  GOOGLE_WALLET_ISSUER_ID?: string
  GOOGLE_SA_EMAIL?: string
  GOOGLE_SA_KEY?: string
}

export interface User {
  id: string
  email: string
  full_name: string | null
  /** Su celular como cliente (+504XXXXXXXX), para unirse a programas desde la app. */
  phone: string | null
}

export const USER_COLUMNS = 'id, email, full_name, phone'

/** La cuenta compartida de la demo abierta (DEMO_OPEN). «.invalid» no recibe correos: nadie entra con código. */
export const DEMO_EMAIL = 'demo@demo.invalid'

/** Los clientes de prueba de la demo abierta con billetera (src/demoOpen.ts): Andrea Paz y Luis Mejía. */
export const DEMO_CUSTOMER_EMAIL = 'cliente@demo.invalid'
export const DEMO_CUSTOMER2_EMAIL = 'cliente2@demo.invalid'

export type AppEnv = { Bindings: Env; Variables: { user: User; sessionHash: string } }

export type ProgramType = 'sellos' | 'puntos' | 'cashback' | 'giftcard'

export interface Business {
  id: string
  owner_id: string
  name: string
  slug: string
  category: string | null
  city: string
  created_at: string
  /** Cambia cada vez que se sube el logo; NULL = sin logo. */
  logo_version: number | null
  /** Igual, para el logo horizontal (el que va arriba en el pase, como «ITALO»). */
  wordmark_version?: number | null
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
  created_at: string
  // El diseño de la tarjeta (src/cardDesign.ts); NULL = el valor por defecto.
  text_color?: string | null
  stamp_icon?: string | null
  reward_icon?: string | null
  pattern?: string | null
  logo_text?: string | null
  member_label?: string | null
}

export interface Card {
  id: string
  program_id: string
  customer_name: string
  phone: string
  email: string | null
  stamps: number
  rewards: number
  points: number
  balance_cents: number
  apple_token: string
  google_saved: number
  created_at: string
  updated_at: number
  /** La cuenta del cliente que la guardó en la app (NULL si no la tiene en ninguna). */
  user_id: string | null
}

/** Columnas del programa que viajan a la app (en la tarjeta pública y en el panel). */
export const PROGRAM_COLUMNS = 'id, business_id, type, name, color, reward, stamps_goal, points_per_100, reward_points, cashback_bp, active, created_at, text_color, stamp_icon, reward_icon, pattern, logo_text, member_label'
