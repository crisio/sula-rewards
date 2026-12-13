import { Hono } from 'hono'
import type { Context } from 'hono'
import { USER_COLUMNS, type AppEnv, type Business, type Card, type Env, type Program, type User } from './env'
import { ownedBusiness } from './access'
import { afterCardChange, applyCardAction, cardDetail, cardView, createCard } from './cards'
import { hmacBase64url, safeEqual } from './crypto'
import { fail } from './errors'
import { logoUrl } from './logo'
import { lempiras, MAX_CENTS, normalizePhone } from './rules'

// Billetera del cliente: saldo en lempiras, puntos que suben de nivel, un QR que cambia cada 30 s para pagar en caja con
// su saldo (y en el mismo cobro se le suma el sello o los puntos del comercio) o para que le recarguen en efectivo, y su
// estado de cuenta. Solo con WALLET_ENABLED = "true"; sin ella, 404. Dos formas, según WALLET_SCOPE:
//   - «negocio» (Sula Rewards, dinero real): el saldo es de cada negocio (wallet_balances), se carga en efectivo en su
//     caja y solo se usa ahí. Sin transferencias. Los puntos y el nivel siguen siendo de toda la red (wallets).
//   - «red» (sin la var; ClinPays): un solo saldo para toda la red (wallets.balance_cents) y transferencias a otro celular.
// La recarga de prueba (método «demo») solo existe con WALLET_DEMO_TOPUP = "true" (ClinPays). Nunca se piden ni se
// guardan datos de tarjetas ni de ningún medio de pago.
//
//   GET  /me/wallet                    → { balance_cents, points, lifetime_points, level, phone, scope, topup, transfer, balances }
//   GET  /me/wallet/movements?type=    → los últimos 50 (lempiras | puntos)
//   POST /me/wallet/topup              { amount_cents, method: "demo" | "tarjeta", card?: { brand, last4 } }
//                                      (solo con WALLET_DEMO_TOPUP; «tarjeta» es el checkout de prueba: nunca el número)
//   POST /me/wallet/pay-code           → { code, expires_at }
//   POST /me/wallet/transfer           { phone, amount_cents }            (solo en «red»)
//   POST /me/wallet/giftcard           { card_id, amount_cents }          (solo en «red»: carga una gift card suya)
//   POST /businesses/:id/wallet/lookup { code }                (el dueño del negocio, en caja)
//   POST /businesses/:id/wallet/charge { code, amount_cents }
//   POST /businesses/:id/wallet/topup  { code, amount_cents }  (recarga en efectivo en caja)

/** Recarga de L 200 a L 2,000 por vez. */
export const MIN_TOPUP = 20_000
export const MAX_TOPUP = 200_000
/** Recarga en efectivo en caja: de L 10 a L 5,000 por vez. */
export const MIN_CASH_TOPUP = 1_000
export const MAX_CASH_TOPUP = 500_000
/** Saldo máximo de una billetera (en «negocio», en cada negocio): L 20,000. */
export const MAX_BALANCE = 2_000_000
/** Cuánto vale el código de pago (el QR). */
export const PAY_CODE_TTL = 30_000
const PAY_PREFIX = 'CPW1'
/** La nota de las recargas de prueba. */
export const DEMO_TOPUP_NOTE = 'Pago de prueba (demo)'
/** Las marcas de tarjeta del checkout de prueba. */
// «otra»: cualquier otra tarjeta (en la demo se acepta cualquiera; la nota dice «Tarjeta terminada en …»).
const CARD_BRANDS: Record<string, string> = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', otra: 'Tarjeta' }

/**
 * La nota de una recarga con tarjeta del checkout de prueba: «Visa terminada en 4242 (prueba)». La API solo recibe la
 * marca y los últimos 4 dígitos: el número completo y el CVV se quedan en el teléfono (en la versión real los toma la
 * pasarela de ClinPays y aquí solo llega su aprobación). Si llega algo que parece un número de tarjeta, se rechaza.
 */
export function cardTopupNote(card: unknown) {
  const c = (card ?? {}) as Record<string, unknown>
  const keys = Object.keys(c)
  if (JSON.stringify(card ?? null).match(/\d{7,}/) || keys.some((k) => k !== 'brand' && k !== 'last4'))
    fail(400, 'No mandes los datos completos de la tarjeta: solo la marca y los últimos 4 dígitos')
  const brand = typeof c.brand === 'string' ? CARD_BRANDS[c.brand] : undefined
  if (!brand || typeof c.last4 !== 'string' || !/^\d{4}$/.test(c.last4)) fail(400, 'Falta la tarjeta: su marca y los últimos 4 dígitos')
  return `${brand} terminada en ${c.last4} (prueba)`
}
/** La nota de las recargas en efectivo en caja. */
export const CASH_TOPUP_NOTE = 'Efectivo en caja'

const NOT_A_WALLET = 'Ese código no es de una billetera'
const EXPIRED = 'Ese código ya venció: pídele que lo abra de nuevo'

/** Los niveles por puntos ganados en total. */
export const LEVELS = [
  { name: 'Bronce', min: 0 },
  { name: 'Plata', min: 2_000 },
  { name: 'Oro', min: 6_000 },
  { name: 'Platino', min: 15_000 },
]

export type WalletKind = 'recarga' | 'pago' | 'envio' | 'recibido' | 'giftcard'

interface Wallet {
  user_id: string
  balance_cents: number
  points: number
  lifetime_points: number
  created_at: string
}

/** 1 punto por cada L 10 recargados o pagados con saldo. */
export const walletPoints = (cents: number) => Math.floor(cents / 1000)

/** El nivel, el siguiente y cuánto lleva hacia él (de 0 a 1; 1 en el último). */
export function levelFor(lifetimePoints: number) {
  let i = LEVELS.length - 1
  while (i > 0 && lifetimePoints < LEVELS[i].min) i--
  const level = LEVELS[i]
  const next = LEVELS[i + 1] ?? null
  // Hacia abajo: 5,999 de 6,000 no llena la barra.
  const progress = next ? Math.min(1, Math.max(0, Math.floor(((lifetimePoints - level.min) / (next.min - level.min)) * 1000) / 1000)) : 1
  return { name: level.name, min: level.min, next: next && { name: next.name, min: next.min }, progress }
}

/** Cómo se llama la persona en caja y en las transferencias. */
export const displayName = (user: Pick<User, 'full_name'>) => user.full_name?.trim() || 'Cliente'

const walletEnabled = (env: Env) => env.WALLET_ENABLED === 'true'

/** «negocio»: el saldo es de cada negocio; «red»: uno solo para toda la red. */
export type WalletScope = 'red' | 'negocio'
export const walletScope = (env: Env): WalletScope => (env.WALLET_SCOPE === 'negocio' ? 'negocio' : 'red')
const demoTopup = (env: Env) => env.WALLET_DEMO_TOPUP === 'true'

function requireWallet(c: Context<AppEnv>) {
  if (!walletEnabled(c.env)) fail(404, 'No encontrado')
}

const readBody = (c: Context<AppEnv>) => c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)

/** Monto en centavos (entero) entre `min` y `max`. */
function amount(value: unknown, min: number, max: number, message: string) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) fail(400, message)
  return n
}

/** La billetera de alguien; si no tiene, se le crea vacía. */
export async function ensureWallet(db: D1Database, userId: string) {
  const [, row] = await db.batch<Wallet>([
    db.prepare('INSERT INTO wallets (user_id, created_at) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING').bind(userId, new Date().toISOString()),
    db.prepare('SELECT * FROM wallets WHERE user_id = ?').bind(userId),
  ])
  return row.results[0]
}

/**
 * Deja la billetera de alguien tal cual: sin billetera (`null`) o con su saldo, sus puntos y sus movimientos. Para la
 * demo abierta (src/demoOpen.ts). Los montos de los movimientos deben cuadrar con el saldo y los puntos.
 */
export function setWalletStatements(
  db: D1Database,
  userId: string,
  seed: {
    balance_cents: number
    points: number
    lifetime_points: number
    created_at: string
    movements: { kind: WalletKind; cents: number; points: number; business_id: string | null; note: string | null; created_at: string }[]
  } | null,
) {
  const statements = [
    db.prepare('DELETE FROM wallet_movements WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM wallets WHERE user_id = ?').bind(userId),
  ]
  if (!seed) return statements
  statements.push(
    db
      .prepare('INSERT INTO wallets (user_id, balance_cents, points, lifetime_points, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(userId, seed.balance_cents, seed.points, seed.lifetime_points, seed.created_at),
  )
  for (const m of seed.movements) {
    statements.push(
      db
        .prepare('INSERT INTO wallet_movements (id, user_id, kind, cents, points, business_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(crypto.randomUUID(), userId, m.kind, m.cents, m.points, m.business_id, m.note, m.created_at),
    )
  }
  return statements
}

// --- El código de pago (QR) ---------------------------------------------------------------------------------------
// CPW1.<user_id>.<exp_ms>.<firma>: la firma es el HMAC-SHA256 (base64url, 22 caracteres) de lo anterior con
// AUTH_SECRET. Vale 30 s y se revisa sin base de datos.

const signPayload = async (secret: string, payload: string) => (await hmacBase64url(secret, payload)).slice(0, 22)

export async function payCode(secret: string, userId: string, now = Date.now()) {
  const exp = now + PAY_CODE_TTL
  const payload = `${PAY_PREFIX}.${userId}.${exp}`
  return { code: `${payload}.${await signPayload(secret, payload)}`, expires_at: new Date(exp).toISOString() }
}

/** El id de la persona del código, si la firma es buena y no ha vencido. */
export async function readPayCode(secret: string, raw: unknown, now = Date.now()) {
  const parts = (typeof raw === 'string' ? raw.trim() : '').split('.')
  if (parts.length !== 4) fail(400, NOT_A_WALLET)
  const [prefix, userId, exp, signature] = parts
  if (prefix !== PAY_PREFIX || !userId || !/^\d{1,15}$/.test(exp) || !/^[\w-]{22}$/.test(signature)) fail(400, NOT_A_WALLET)
  if (!safeEqual(signature, await signPayload(secret, `${prefix}.${userId}.${exp}`))) fail(400, NOT_A_WALLET)
  if (now > Number(exp)) fail(400, EXPIRED)
  return userId
}

// --- Movimientos --------------------------------------------------------------------------------------------------

interface MovementRow {
  id: string
  kind: WalletKind
  cents: number
  points: number
  business_name: string | null
  business_slug: string | null
  counterpart: string | null
  note: string | null
  created_at: string
}

const MOVEMENT_SELECT = `SELECT m.id, m.kind, m.cents, m.points, b.name AS business_name, b.slug AS business_slug, m.counterpart, m.note, m.created_at
  FROM wallet_movements m LEFT JOIN businesses b ON b.id = m.business_id`

const movementView = (m: MovementRow) => ({
  id: m.id,
  kind: m.kind,
  cents: m.cents,
  points: m.points,
  business: m.business_name !== null && m.business_slug !== null ? { name: m.business_name, slug: m.business_slug } : null,
  counterpart: m.counterpart,
  note: m.note,
  created_at: m.created_at,
})

const movementById = (db: D1Database, id: string) =>
  db.prepare(`${MOVEMENT_SELECT} WHERE m.id = ?`).bind(id).first<MovementRow>().then((m) => m && movementView(m))

// --- El saldo de cada negocio («negocio») --------------------------------------------------------------------------

interface BalanceRow {
  id: string
  name: string
  slug: string
  logo_version: number | null
  balance_cents: number
}

/** Los negocios donde tiene o tuvo saldo, el de más saldo primero. */
async function businessBalances(c: Context<AppEnv>, userId: string) {
  const { results } = await c.env.DB.prepare(
    `SELECT b.id, b.name, b.slug, b.logo_version, s.balance_cents FROM wallet_balances s JOIN businesses b ON b.id = s.business_id
     WHERE s.user_id = ? ORDER BY s.balance_cents DESC, b.name`,
  )
    .bind(userId)
    .all<BalanceRow>()
  const origin = new URL(c.req.url).origin
  return results.map((b) => ({ business: { id: b.id, name: b.name, slug: b.slug, logo_url: logoUrl(origin, b) }, balance_cents: b.balance_cents }))
}

/** Su saldo en un negocio (0 si nunca le cargaron ahí). */
const balanceAt = async (db: D1Database, userId: string, businessId: string) =>
  (await db.prepare('SELECT balance_cents FROM wallet_balances WHERE user_id = ? AND business_id = ?').bind(userId, businessId).first<number>('balance_cents')) ?? 0

// --- La persona con sesión ----------------------------------------------------------------------------------------

export const billeteraRoutes = new Hono<AppEnv>()

billeteraRoutes.get('/', async (c) => {
  requireWallet(c)
  const wallet = await ensureWallet(c.env.DB, c.var.user.id)
  const scope = walletScope(c.env)
  const balances = scope === 'negocio' ? await businessBalances(c, c.var.user.id) : []
  return c.json({
    // En «negocio», la suma de lo que tiene en cada negocio.
    balance_cents: scope === 'negocio' ? balances.reduce((sum, b) => sum + b.balance_cents, 0) : wallet.balance_cents,
    points: wallet.points,
    lifetime_points: wallet.lifetime_points,
    level: levelFor(wallet.lifetime_points),
    phone: c.var.user.phone,
    scope,
    topup: demoTopup(c.env) ? 'demo' : 'caja',
    transfer: scope === 'red',
    balances,
  })
})

// Estado de cuenta: «lempiras», los que mueven saldo; «puntos», los que mueven puntos; sin tipo, todos.
billeteraRoutes.get('/movements', async (c) => {
  requireWallet(c)
  const type = c.req.query('type')
  if (type !== undefined && type !== 'lempiras' && type !== 'puntos') fail(400, 'El tipo debe ser lempiras o puntos')
  const filter = type === 'lempiras' ? 'AND m.cents != 0' : type === 'puntos' ? 'AND m.points != 0' : ''
  const { results } = await c.env.DB.prepare(`${MOVEMENT_SELECT} WHERE m.user_id = ? ${filter} ORDER BY m.created_at DESC, m.rowid DESC LIMIT 50`)
    .bind(c.var.user.id)
    .all<MovementRow>()
  return c.json(results.map(movementView))
})

// Recarga de prueba (solo con WALLET_DEMO_TOPUP, ClinPays). Donde el dinero es real, la recarga se hace en caja.
billeteraRoutes.post('/topup', async (c) => {
  requireWallet(c)
  if (!demoTopup(c.env)) fail(403, 'Aquí la recarga se hace en caja: paga en efectivo y muestra tu QR')
  const body = await readBody(c)
  if (body.method !== 'demo' && body.method !== 'tarjeta') fail(400, 'Por ahora solo se puede recargar con el pago de prueba')
  const note = body.method === 'tarjeta' ? cardTopupNote(body.card) : DEMO_TOPUP_NOTE
  const cents = amount(body.amount_cents, MIN_TOPUP, MAX_TOPUP, `La recarga es de ${lempiras(MIN_TOPUP)} a ${lempiras(MAX_TOPUP)}`)
  const db = c.env.DB
  const userId = c.var.user.id
  await ensureWallet(db, userId)
  const earned = walletPoints(cents)
  const id = crypto.randomUUID()
  // El movimiento y el saldo van juntos: solo cambia la billetera si el movimiento entró (sin pasar del máximo).
  const [, updated] = await db.batch<Pick<Wallet, 'balance_cents' | 'points'>>([
    db
      .prepare(
        `INSERT INTO wallet_movements (id, user_id, kind, cents, points, note, created_at)
         SELECT ?1, user_id, 'recarga', ?2, ?3, ?4, ?5 FROM wallets WHERE user_id = ?6 AND balance_cents + ?2 <= ?7`,
      )
      .bind(id, cents, earned, note, new Date().toISOString(), userId, MAX_BALANCE),
    db
      .prepare(
        `UPDATE wallets SET balance_cents = balance_cents + ?1, points = points + ?2, lifetime_points = lifetime_points + ?2
         WHERE user_id = ?3 AND changes() = 1 RETURNING balance_cents, points`,
      )
      .bind(cents, earned, userId),
  ])
  const wallet = updated.results[0]
  if (!wallet) fail(409, `Tu saldo no puede pasar de ${lempiras(MAX_BALANCE)}`)
  return c.json({ balance_cents: wallet.balance_cents, points: wallet.points, points_earned: earned, movement: await movementById(db, id) })
})

// El código del QR para pagar en caja. Cambia cada vez y vale 30 s.
billeteraRoutes.post('/pay-code', async (c) => {
  requireWallet(c)
  return c.json(await payCode(c.env.AUTH_SECRET, c.var.user.id))
})

// Enviar saldo a otro celular con cuenta. Dos movimientos: «envio» (−) y «recibido» (+), con el nombre del otro.
billeteraRoutes.post('/transfer', async (c) => {
  requireWallet(c)
  if (walletScope(c.env) === 'negocio') fail(403, 'Aquí el saldo es de cada negocio: no se puede enviar')
  const body = await readBody(c)
  const phone = normalizePhone(body.phone)
  const cents = amount(body.amount_cents, 1, MAX_BALANCE, `El monto debe ser de ${lempiras(1)} a ${lempiras(MAX_BALANCE)}`)
  const me = c.var.user
  if (me.phone === phone) fail(400, 'No puedes enviarte saldo a ti mismo')
  const db = c.env.DB
  const to = await db
    .prepare('SELECT id, full_name FROM users WHERE phone = ? AND id != ? ORDER BY created_at, rowid LIMIT 1')
    .bind(phone, me.id)
    .first<Pick<User, 'id' | 'full_name'>>()
  if (!to) fail(404, 'Ese celular no tiene cuenta')
  await ensureWallet(db, me.id)
  await ensureWallet(db, to.id)

  const now = new Date().toISOString()
  // Todo o nada: sale de una billetera solo si alcanza y si la otra no pasa del máximo; entra solo si salió.
  const [, sent] = await db.batch<Pick<Wallet, 'balance_cents'>>([
    db
      .prepare(
        `INSERT INTO wallet_movements (id, user_id, kind, cents, points, counterpart, created_at)
         SELECT ?1, user_id, 'envio', -?2, 0, ?3, ?4 FROM wallets
         WHERE user_id = ?5 AND balance_cents >= ?2 AND (SELECT balance_cents FROM wallets WHERE user_id = ?6) + ?2 <= ?7`,
      )
      .bind(crypto.randomUUID(), cents, displayName(to), now, me.id, to.id, MAX_BALANCE),
    db.prepare('UPDATE wallets SET balance_cents = balance_cents - ?1 WHERE user_id = ?2 AND changes() = 1 RETURNING balance_cents').bind(cents, me.id),
    db
      .prepare(
        `INSERT INTO wallet_movements (id, user_id, kind, cents, points, counterpart, created_at)
         SELECT ?1, user_id, 'recibido', ?2, 0, ?3, ?4 FROM wallets WHERE user_id = ?5 AND changes() = 1`,
      )
      .bind(crypto.randomUUID(), cents, displayName(me), now, to.id),
    db.prepare('UPDATE wallets SET balance_cents = balance_cents + ?1 WHERE user_id = ?2 AND changes() = 1').bind(cents, to.id),
  ])
  const wallet = sent.results[0]
  if (!wallet) {
    const mine = await ensureWallet(db, me.id)
    if (mine.balance_cents < cents) fail(409, `Saldo insuficiente: tienes ${lempiras(mine.balance_cents)}`)
    fail(409, `No se puede: su saldo no puede pasar de ${lempiras(MAX_BALANCE)}`)
  }
  return c.json({ balance_cents: wallet.balance_cents, to: { name: displayName(to) } })
})

// Cargar una gift card suya con el saldo de la billetera (solo en «red»: en «negocio» el saldo ya es de cada negocio).
// Dos movimientos: «giftcard» (−) en la billetera, con el negocio, y «recarga» (+) en la tarjeta. No da puntos: el
// dinero ya los dio cuando entró a la billetera.
billeteraRoutes.post('/giftcard', async (c) => {
  requireWallet(c)
  if (walletScope(c.env) === 'negocio') fail(403, 'Aquí el saldo es de cada negocio: la gift card se recarga en su caja')
  const body = await readBody(c)
  if (typeof body.card_id !== 'string' || body.card_id === '') fail(400, 'Falta la gift card')
  const cents = amount(body.amount_cents, 100, MAX_BALANCE, `El monto debe ser de ${lempiras(100)} a ${lempiras(MAX_BALANCE)}`)
  const db = c.env.DB
  const me = c.var.user
  const card = await db.prepare('SELECT * FROM cards WHERE id = ? AND user_id = ?').bind(body.card_id, me.id).first<Card>()
  if (!card) fail(404, 'No encontramos esa tarjeta en tu cuenta')
  const program = await db.prepare('SELECT * FROM programs WHERE id = ?').bind(card.program_id).first<Program>()
  const business = program && (await db.prepare('SELECT * FROM businesses WHERE id = ?').bind(program.business_id).first<Business>())
  if (!program || !business) fail(404, 'Esa tarjeta ya no existe')
  if (program.type !== 'giftcard') fail(400, 'Con tu saldo solo se cargan gift cards')
  if (!program.active) fail(409, 'Esta gift card está pausada')
  await ensureWallet(db, me.id)

  const now = new Date().toISOString()
  // Todo o nada: sale de la billetera solo si alcanza y si la tarjeta no pasa de su tope; entra a la tarjeta solo si salió.
  const [, paid, , loaded] = await db.batch([
    db
      .prepare(
        `INSERT INTO wallet_movements (id, user_id, kind, cents, points, business_id, note, created_at)
         SELECT ?1, user_id, 'giftcard', -?2, 0, ?3, ?4, ?5 FROM wallets
         WHERE user_id = ?6 AND balance_cents >= ?2 AND (SELECT balance_cents FROM cards WHERE id = ?7) + ?2 <= ?8`,
      )
      .bind(crypto.randomUUID(), cents, business.id, program.name, now, me.id, card.id, MAX_CENTS),
    db.prepare('UPDATE wallets SET balance_cents = balance_cents - ?1 WHERE user_id = ?2 AND changes() = 1 RETURNING balance_cents').bind(cents, me.id),
    db
      .prepare(
        `INSERT INTO movements (id, card_id, kind, cents, by_user)
         SELECT ?1, id, 'recarga', CAST(?2 AS INTEGER), ?3 FROM cards WHERE id = ?4 AND changes() = 1`,
      )
      .bind(crypto.randomUUID(), cents, me.id, card.id),
    db
      .prepare('UPDATE cards SET balance_cents = balance_cents + CAST(?1 AS INTEGER), updated_at = ?2 WHERE id = ?3 AND changes() = 1 RETURNING *')
      .bind(cents, Date.now(), card.id),
  ])
  const wallet = paid.results[0] as Pick<Wallet, 'balance_cents'> | undefined
  const next = loaded.results[0] as Card | undefined
  if (!wallet || !next) {
    const mine = await ensureWallet(db, me.id)
    if (mine.balance_cents < cents) fail(409, `Saldo insuficiente: tienes ${lempiras(mine.balance_cents)}`)
    fail(409, `La gift card no puede pasar de ${lempiras(MAX_CENTS)}`)
  }
  afterCardChange(c, next, program, business)
  return c.json({ balance_cents: wallet.balance_cents, loaded_cents: cents, card: cardView(c.env, new URL(c.req.url).origin, next, program, business) })
})

// --- Caja: el dueño del negocio cobra con el QR de la billetera ----------------------------------------------------

/** La persona del código (firma y vigencia) con su billetera. */
async function customerFromCode(c: Context<AppEnv>, code: unknown) {
  const userId = await readPayCode(c.env.AUTH_SECRET, code)
  const customer = await c.env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).bind(userId).first<User>()
  if (!customer) fail(404, 'Esa billetera ya no existe')
  return { customer, wallet: await ensureWallet(c.env.DB, customer.id) }
}

/**
 * La tarjeta del cliente en el programa: la de su cuenta; si no, la que ya tiene ese programa con su celular (la que
 * el cajero encontraría buscando su número; no pasa a su cuenta porque el celular nadie lo ha verificado); si no, una
 * nueva con su nombre y su celular, ya en su cuenta. Sin celular no se crea.
 */
async function loyaltyCard(c: Context<AppEnv>, program: Program, customer: User): Promise<Card | null> {
  const db = c.env.DB
  const mine = await db.prepare('SELECT * FROM cards WHERE program_id = ? AND user_id = ? ORDER BY updated_at DESC LIMIT 1').bind(program.id, customer.id).first<Card>()
  if (mine) return mine
  if (!customer.phone) return null
  const byPhone = await db.prepare('SELECT * FROM cards WHERE program_id = ? AND phone = ?').bind(program.id, customer.phone).first<Card>()
  if (byPhone) return byPhone
  return createCard(c.env, program, { customer_name: displayName(customer), phone: customer.phone, email: null }, { byUser: c.var.user.id, userId: customer.id })
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** Una línea para caja: «+1 sello (5 de 8)», «+40 puntos», «+L 15.00 de cashback». */
function loyaltyLine(program: Program, card: Card, result: { rewards: number; points: number; cents: number }) {
  switch (program.type) {
    case 'sellos': {
      const goal = program.stamps_goal ?? 0
      return result.rewards > 0 ? `+1 sello (${goal} de ${goal}): ¡ganó ${program.reward}!` : `+1 sello (${card.stamps} de ${goal})`
    }
    case 'puntos':
      return `+${count(result.points, 'punto', 'puntos')}`
    default:
      return `+${lempiras(result.cents)} de cashback`
  }
}

export const billeteraCajaRoutes = new Hono<AppEnv>()

// Escanear el QR: quién es, cuánto saldo tiene (en «negocio», en este negocio) y su nivel.
billeteraCajaRoutes.post('/:id/wallet/lookup', async (c) => {
  requireWallet(c)
  const business = await ownedBusiness(c, c.req.param('id'))
  const body = await readBody(c)
  const { customer, wallet } = await customerFromCode(c, body.code)
  const scope = walletScope(c.env)
  return c.json({
    customer: { name: displayName(customer) },
    balance_cents: scope === 'negocio' ? await balanceAt(c.env.DB, customer.id, business.id) : wallet.balance_cents,
    level: { name: levelFor(wallet.lifetime_points).name },
    scope,
  })
})

// Cobrar con el saldo y, en el mismo paso, sumarle al cliente el programa del negocio (el primer programa activo que
// no sea gift card): un sello, o una compra por el monto cobrado en puntos y cashback.
billeteraCajaRoutes.post('/:id/wallet/charge', async (c) => {
  requireWallet(c)
  const business = await ownedBusiness(c, c.req.param('id'))
  const body = await readBody(c)
  const { customer } = await customerFromCode(c, body.code)
  const cents = amount(body.amount_cents, 1, MAX_BALANCE, `El monto debe ser de ${lempiras(1)} a ${lempiras(MAX_BALANCE)}`)
  const db = c.env.DB
  const program = await db
    .prepare("SELECT * FROM programs WHERE business_id = ? AND active = 1 AND type != 'giftcard' ORDER BY created_at, rowid LIMIT 1")
    .bind(business.id)
    .first<Program>()

  // 1) El cobro: el movimiento y el saldo van juntos, y solo si le alcanza. En «negocio», del saldo de este negocio (y
  // los puntos, a la billetera de la red, solo si el saldo cambió).
  const earned = walletPoints(cents)
  const now = new Date().toISOString()
  const negocio = walletScope(c.env) === 'negocio'
  const movement = db.prepare(
    negocio
      ? `INSERT INTO wallet_movements (id, user_id, kind, cents, points, business_id, note, created_at)
         SELECT ?1, user_id, 'pago', -?2, ?3, ?4, ?5, ?6 FROM wallet_balances WHERE user_id = ?7 AND business_id = ?4 AND balance_cents >= ?2`
      : `INSERT INTO wallet_movements (id, user_id, kind, cents, points, business_id, note, created_at)
         SELECT ?1, user_id, 'pago', -?2, ?3, ?4, ?5, ?6 FROM wallets WHERE user_id = ?7 AND balance_cents >= ?2`,
  ).bind(crypto.randomUUID(), cents, earned, business.id, program?.name ?? null, now, customer.id)
  const [, charged] = await db.batch<Pick<Wallet, 'balance_cents'>>(
    negocio
      ? [
          movement,
          db
            .prepare(
              `UPDATE wallet_balances SET balance_cents = balance_cents - ?1, updated_at = ?2
               WHERE user_id = ?3 AND business_id = ?4 AND changes() = 1 RETURNING balance_cents`,
            )
            .bind(cents, now, customer.id, business.id),
          db.prepare('UPDATE wallets SET points = points + ?1, lifetime_points = lifetime_points + ?1 WHERE user_id = ?2 AND changes() = 1').bind(earned, customer.id),
        ]
      : [
          movement,
          db
            .prepare(
              `UPDATE wallets SET balance_cents = balance_cents - ?1, points = points + ?2, lifetime_points = lifetime_points + ?2
               WHERE user_id = ?3 AND changes() = 1 RETURNING balance_cents`,
            )
            .bind(cents, earned, customer.id),
        ],
  )
  const wallet = charged.results[0]
  if (!wallet) {
    if (negocio) fail(409, `Saldo insuficiente en este negocio: tiene ${lempiras(await balanceAt(db, customer.id, business.id))}`)
    const { balance_cents } = await ensureWallet(db, customer.id)
    fail(409, `Saldo insuficiente: tiene ${lempiras(balance_cents)}`)
  }

  // 2) La lealtad del negocio, con la misma lógica de POST /cards/:id/actions (y su aviso a los pases). El cobro ya
  // entró: si esto falla (por ejemplo, el saldo de cashback llegó a su tope), se responde el cobro sin sumar, para que
  // en caja no lo vuelvan a cobrar.
  let card: Awaited<ReturnType<typeof cardDetail>> | null = null
  let loyalty: string | null = null
  if (program) {
    try {
      const before = await loyaltyCard(c, program, customer)
      if (before) {
        const action = program.type === 'sellos' ? 'sello' : 'compra'
        const { card: next, result } = await applyCardAction(c, before, program, business, action, { amount_cents: cents })
        card = await cardDetail(c, next, program, business)
        loyalty = loyaltyLine(program, next, result)
      }
    } catch (err) {
      console.error('billetera: no se sumó la lealtad', err)
    }
  }

  return c.json({
    charged_cents: cents,
    balance_cents: wallet.balance_cents,
    points_earned: earned,
    customer: { name: displayName(customer) },
    card,
    loyalty,
  })
})

// Recargar en efectivo en caja: el cliente paga en caja y el cajero le carga el saldo escaneando su QR. En «negocio», al
// saldo de este negocio (y solo se usa aquí); en «red», a su billetera. Puntos como toda recarga.
billeteraCajaRoutes.post('/:id/wallet/topup', async (c) => {
  requireWallet(c)
  const business = await ownedBusiness(c, c.req.param('id'))
  const body = await readBody(c)
  const { customer } = await customerFromCode(c, body.code)
  const cents = amount(body.amount_cents, MIN_CASH_TOPUP, MAX_CASH_TOPUP, `La recarga es de ${lempiras(MIN_CASH_TOPUP)} a ${lempiras(MAX_CASH_TOPUP)}`)
  const db = c.env.DB
  const earned = walletPoints(cents)
  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  const negocio = walletScope(c.env) === 'negocio'
  // Todo o nada: el movimiento entra solo si el saldo no pasa del máximo, y el saldo y los puntos cambian solo si entró.
  const statements =
    negocio
      ? [
          db
            .prepare('INSERT INTO wallet_balances (user_id, business_id, updated_at) VALUES (?, ?, ?) ON CONFLICT (user_id, business_id) DO NOTHING')
            .bind(customer.id, business.id, now),
          db
            .prepare(
              `INSERT INTO wallet_movements (id, user_id, kind, cents, points, business_id, note, created_at)
               SELECT ?1, user_id, 'recarga', ?2, ?3, ?4, ?5, ?6 FROM wallet_balances WHERE user_id = ?7 AND business_id = ?4 AND balance_cents + ?2 <= ?8`,
            )
            .bind(id, cents, earned, business.id, CASH_TOPUP_NOTE, now, customer.id, MAX_BALANCE),
          db
            .prepare(
              `UPDATE wallet_balances SET balance_cents = balance_cents + ?1, updated_at = ?2
               WHERE user_id = ?3 AND business_id = ?4 AND changes() = 1 RETURNING balance_cents`,
            )
            .bind(cents, now, customer.id, business.id),
          db.prepare('UPDATE wallets SET points = points + ?1, lifetime_points = lifetime_points + ?1 WHERE user_id = ?2 AND changes() = 1').bind(earned, customer.id),
        ]
      : [
          db
            .prepare(
              `INSERT INTO wallet_movements (id, user_id, kind, cents, points, business_id, note, created_at)
               SELECT ?1, user_id, 'recarga', ?2, ?3, ?4, ?5, ?6 FROM wallets WHERE user_id = ?7 AND balance_cents + ?2 <= ?8`,
            )
            .bind(id, cents, earned, business.id, CASH_TOPUP_NOTE, now, customer.id, MAX_BALANCE),
          db
            .prepare(
              `UPDATE wallets SET balance_cents = balance_cents + ?1, points = points + ?2, lifetime_points = lifetime_points + ?2
               WHERE user_id = ?3 AND changes() = 1 RETURNING balance_cents`,
            )
            .bind(cents, earned, customer.id),
        ]
  const results = await db.batch<Pick<Wallet, 'balance_cents'>>(statements)
  const loaded = results[negocio ? 2 : 1].results[0]
  if (!loaded) fail(409, `Su saldo no puede pasar de ${lempiras(MAX_BALANCE)}`)
  return c.json({
    loaded_cents: cents,
    balance_cents: loaded.balance_cents,
    points_earned: earned,
    customer: { name: displayName(customer) },
    movement: await movementById(db, id),
  })
})
