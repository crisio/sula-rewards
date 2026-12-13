import { Hono } from 'hono'
import { DEMO_CUSTOMER2_EMAIL, DEMO_CUSTOMER_EMAIL, DEMO_EMAIL, USER_COLUMNS, type AppEnv, type Env, type Program, type User } from './env'
import { createSession } from './auth'
import { createCard } from './cards'
import { fail } from './errors'
import { slugify } from './businesses'
import { DEMO_BUSINESSES, NETWORK_BUSINESSES, pickSlugs, runSeed, SAMPLE_PHONE, type SeedPlan } from './demo'
import { DEMO_TOPUP_NOTE, setWalletStatements, walletPoints, type WalletKind } from './billetera'
import { todayInHonduras } from './promotions'

// Demo abierta de ClinPays Rewards: cualquiera entra sin registrarse a una cuenta compartida (DEMO_EMAIL) con los 3
// comercios de ejemplo, y hay una red de 6 comercios más de dueños ficticios para el back office. Solo con
// DEMO_OPEN = "true" (vars de env.clinpays); sin ella estas rutas responden 404.
//   POST /demo/session           (sin sesión)          → { token, user }
//   GET  /demo/info              (sin sesión)          → { join_slug, card_id }
//   POST /demo/customer-session  (sin sesión)          → { token, user } del cliente de prueba (con WALLET_ENABLED)
//   POST /demo/reset             (una cuenta de la demo) → { ok: true }

export const DEMO_NAME = 'Demo ClinPays'
const NETWORK_EMAILS = NETWORK_BUSINESSES.map((_, i) => `red-${i + 1}@demo.invalid`)
const ALL_EMAILS = [DEMO_EMAIL, ...NETWORK_EMAILS]

const isOpen = (env: Env) => env.DEMO_OPEN === 'true'
export const isDemoAccount = (user: Pick<User, 'email'>) => user.email.toLowerCase() === DEMO_EMAIL

/** Los clientes de prueba de la billetera (src/billetera.ts). Andrea es la de la tarjeta de ejemplo de /demo/info. */
const CUSTOMERS = [
  { email: DEMO_CUSTOMER_EMAIL, name: 'Andrea Paz', phone: SAMPLE_PHONE },
  { email: DEMO_CUSTOMER2_EMAIL, name: 'Luis Mejía', phone: '+50499990001' },
]
const CUSTOMER_EMAILS = CUSTOMERS.map((c) => c.email)
export const isDemoCustomer = (user: Pick<User, 'email'>) => CUSTOMER_EMAILS.includes(user.email.toLowerCase())

/** El comercio de la demo donde Andrea Paz tiene su gift card. */
const GIFT_BUSINESS = 'Restaurante El Fogón'

/** Los comercios de la demo llevan ids fijos (ver ensureDemo). */
const demoBusinessId = (name: string) => {
  const network = NETWORK_BUSINESSES.findIndex((b) => b.name === name)
  return network >= 0 ? `demo-red-${network + 1}` : `demo-${slugify(name)}`
}
const programName = (name: string) => [...DEMO_BUSINESSES, ...NETWORK_BUSINESSES].find((b) => b.name === name)!.programs.find((p) => p.type !== 'giftcard')!.name

type Row = User & { businesses: number }

const loadAccounts = (db: D1Database) =>
  db
    .prepare(
      `SELECT ${USER_COLUMNS}, (SELECT COUNT(*) FROM businesses b WHERE b.owner_id = users.id) AS businesses
       FROM users WHERE email IN (${ALL_EMAILS.map(() => '?').join(', ')})`,
    )
    .bind(...ALL_EMAILS)
    .all<Row>()
    .then((r) => r.results)

/**
 * Asegura la cuenta de la demo y la red con sus datos sembrados. Los comercios de la demo llevan ids fijos: si dos
 * personas abren la demo a la vez con la base vacía, el segundo batch choca con el primero y no se siembra doble.
 */
export async function ensureDemo(env: Env): Promise<User> {
  const db = env.DB
  let accounts = await loadAccounts(db)
  if (accounts.length === ALL_EMAILS.length && accounts.every((a) => a.businesses > 0)) return demoUser(accounts)

  if (accounts.length < ALL_EMAILS.length) {
    const names = [DEMO_NAME, ...NETWORK_BUSINESSES.map((b) => b.owner!)]
    await db
      .prepare(
        `INSERT INTO users (id, email, full_name) VALUES ${ALL_EMAILS.map(() => '(?, ?, ?)').join(', ')} ON CONFLICT (email) DO NOTHING`,
      )
      .bind(...ALL_EMAILS.flatMap((email, i) => [crypto.randomUUID(), email, names[i]]))
      .run()
    accounts = await loadAccounts(db)
  }

  const byEmail = new Map(accounts.map((a) => [a.email, a]))
  const pending: { owner: Row; id: string; seed: (typeof DEMO_BUSINESSES)[number] }[] = []
  const demo = byEmail.get(DEMO_EMAIL)!
  if (!demo.businesses) for (const seed of DEMO_BUSINESSES) pending.push({ owner: demo, id: `demo-${slugify(seed.name)}`, seed })
  NETWORK_EMAILS.forEach((email, i) => {
    const owner = byEmail.get(email)!
    if (!owner.businesses) pending.push({ owner, id: `demo-red-${i + 1}`, seed: NETWORK_BUSINESSES[i] })
  })
  if (!pending.length) return demoUser(accounts)

  const slugs = await pickSlugs(db, pending.map((p) => p.seed.name))
  const plans: SeedPlan[] = []
  pending.forEach((p, i) => {
    let plan = plans.find((x) => x.ownerId === p.owner.id)
    if (!plan) plans.push((plan = { ownerId: p.owner.id, businesses: [], ownCard: p.owner.id === demo.id ? DEMO_NAME : undefined }))
    plan.businesses.push({ id: p.id, slug: slugs[i], seed: p.seed })
  })
  try {
    await runSeed(db, plans, 20261203)
  } catch (err) {
    // Otra petición la sembró al mismo tiempo (los ids fijos chocaron): ya está lista.
    const again = await loadAccounts(db)
    if (!again.every((a) => a.businesses > 0)) throw err
  }
  return demoUser(accounts)
}

function demoUser(accounts: Row[]): User {
  const { businesses: _, ...user } = accounts.find((a) => a.email === DEMO_EMAIL)!
  return user
}

const DAY = 24 * 60 * 60_000

/**
 * La billetera de Andrea: L 350.00 y 1,240 puntos (Bronce, camino a Plata), con 8 movimientos de las últimas cuatro
 * semanas que cuadran con eso (1 punto por cada L 10, como en src/billetera.ts). Nunca queda en negativo.
 */
const DEMO_WALLET: { days: number; hour: number; kind: WalletKind; cents: number; business?: string }[] = [
  { days: 26, hour: 9, kind: 'recarga', cents: 200_000 },
  { days: 23, hour: 18, kind: 'pago', cents: -182_450, business: 'Súper La Colonia Express' },
  { days: 19, hour: 8, kind: 'recarga', cents: 200_000 },
  { days: 16, hour: 16, kind: 'pago', cents: -215_000, business: 'Boutique Amaranto' },
  { days: 11, hour: 12, kind: 'recarga', cents: 150_000 },
  { days: 8, hour: 10, kind: 'pago', cents: -14_550, business: 'Café La Ceiba' },
  { days: 5, hour: 19, kind: 'recarga', cents: 88_000 },
  { days: 2, hour: 13, kind: 'pago', cents: -191_000, business: 'Seguros del Norte' },
]

function demoWallet(now: number) {
  const todayStart = Date.parse(`${todayInHonduras(now)}T06:00:00.000Z`) // medianoche de Honduras, en UTC
  const movements = DEMO_WALLET.map((m) => ({
    kind: m.kind,
    cents: m.cents,
    points: walletPoints(Math.abs(m.cents)),
    business_id: m.business ? demoBusinessId(m.business) : null,
    note: m.business ? programName(m.business) : DEMO_TOPUP_NOTE,
    created_at: new Date(todayStart - m.days * DAY + m.hour * 3_600_000).toISOString(),
  }))
  const points = movements.reduce((a, m) => a + m.points, 0)
  return {
    balance_cents: movements.reduce((a, m) => a + m.cents, 0),
    points,
    lifetime_points: points,
    created_at: new Date(todayStart - 30 * DAY).toISOString(),
    movements,
  }
}

/**
 * Asegura la demo y los clientes de prueba: Andrea Paz (con la tarjeta de ejemplo de Café La Ceiba en su cuenta y su
 * billetera con historial) y Luis Mejía (para transferirle). Con `reset`, los regresa a como empiezan.
 */
export async function ensureDemoCustomer(env: Env, { reset = false } = {}): Promise<User> {
  await ensureDemo(env)
  const db = env.DB
  await db
    .prepare(
      `INSERT INTO users (id, email, full_name, phone) VALUES ${CUSTOMERS.map(() => '(?, ?, ?, ?)').join(', ')}
       ON CONFLICT (email) DO ${reset ? 'UPDATE SET full_name = excluded.full_name, phone = excluded.phone' : 'NOTHING'}`,
    )
    .bind(...CUSTOMERS.flatMap((c) => [crypto.randomUUID(), c.email, c.name, c.phone]))
    .run()
  const user = (await db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`).bind(DEMO_CUSTOMER_EMAIL).first<User>())!
  // La tarjeta de ejemplo (la de /demo/info) va en su cuenta.
  await db
    .prepare('UPDATE cards SET user_id = ?1 WHERE phone = ?2 AND program_id IN (SELECT id FROM programs WHERE business_id = ?3)')
    .bind(user.id, SAMPLE_PHONE, demoBusinessId(DEMO_BUSINESSES[0].name))
    .run()
  // Y una gift card de Restaurante El Fogón con L 500.00, para cargarla con el saldo de su billetera. Se crea aquí (y no al
  // sembrar) para que también salga en una demo que ya estaba sembrada.
  const gift = await db
    .prepare("SELECT * FROM programs WHERE business_id = ? AND type = 'giftcard' AND active = 1 ORDER BY created_at LIMIT 1")
    .bind(demoBusinessId(GIFT_BUSINESS))
    .first<Program>()
  if (gift) {
    const mine = await db.prepare('SELECT id FROM cards WHERE program_id = ? AND phone = ?').bind(gift.id, SAMPLE_PHONE).first('id')
    if (mine) await db.prepare('UPDATE cards SET user_id = ? WHERE id = ?').bind(user.id, mine).run()
    else await createCard(env, gift, { customer_name: 'Andrea Paz', phone: SAMPLE_PHONE, email: null }, { initialCents: 50_000, userId: user.id })
  }
  const hasWallet = await db.prepare('SELECT 1 AS ok FROM wallets WHERE user_id = ?').bind(user.id).first('ok')
  if (reset || !hasWallet) await db.batch(setWalletStatements(db, user.id, demoWallet(Date.now())))
  return user
}

export const demoOpenRoutes = new Hono<AppEnv>()

demoOpenRoutes.post('/session', async (c) => {
  if (!isOpen(c.env)) fail(404, 'No encontrado')
  const user = await ensureDemo(c.env)
  return c.json({ token: await createSession(c.env, user.id), user })
})

// La app del cliente en la demo: entra como Andrea Paz, con su tarjeta de Café La Ceiba y su billetera.
demoOpenRoutes.post('/customer-session', async (c) => {
  if (!isOpen(c.env) || c.env.WALLET_ENABLED !== 'true') fail(404, 'No encontrado')
  const user = await ensureDemoCustomer(c.env)
  return c.json({ token: await createSession(c.env, user.id), user })
})

// Para la página de inicio de la demo: el enlace para unirse a Café La Ceiba y una tarjeta de ejemplo con historial y
// vueltas de ruleta (la de Andrea Paz).
demoOpenRoutes.get('/info', async (c) => {
  if (!isOpen(c.env)) fail(404, 'No encontrado')
  const user = await ensureDemo(c.env)
  const row = await c.env.DB.prepare(
    `SELECT b.slug AS join_slug,
       (SELECT k.id FROM cards k JOIN programs p ON p.id = k.program_id WHERE p.business_id = b.id
        ORDER BY (k.phone = ?2) DESC, k.updated_at DESC LIMIT 1) AS card_id
     FROM businesses b WHERE b.owner_id = ?1 ORDER BY (b.name = ?3) DESC, b.created_at LIMIT 1`,
  )
    .bind(user.id, SAMPLE_PHONE, DEMO_BUSINESSES[0].name)
    .first<{ join_slug: string; card_id: string | null }>()
  if (!row) fail(404, 'La demo no tiene comercios')
  return c.json(row)
})

// Volver a empezar: borra lo que la gente hizo en la demo (comercios, clientes, jugadas, la red, las billeteras de los
// clientes de prueba) y la siembra de nuevo. La puede pedir la cuenta del comercio o la del cliente de prueba.
demoOpenRoutes.post('/reset', async (c) => {
  if (!isOpen(c.env)) fail(404, 'No encontrado')
  if (!isDemoAccount(c.var.user) && !isDemoCustomer(c.var.user)) fail(403, 'Solo la cuenta de demostración puede reiniciar la demo')
  const db = c.env.DB
  const owner = 'SELECT id FROM users WHERE email = ?'
  const customers = `SELECT id FROM users WHERE email IN (${CUSTOMER_EMAILS.map(() => '?').join(', ')})`
  await db.batch([
    db.prepare(`DELETE FROM businesses WHERE owner_id = (${owner})`).bind(DEMO_EMAIL),
    db.prepare(`DELETE FROM users WHERE email IN (${NETWORK_EMAILS.map(() => '?').join(', ')})`).bind(...NETWORK_EMAILS),
    db.prepare(`UPDATE cards SET user_id = NULL WHERE user_id = (${owner})`).bind(DEMO_EMAIL),
    db.prepare('UPDATE users SET full_name = ?, phone = NULL WHERE email = ?').bind(DEMO_NAME, DEMO_EMAIL),
    // Los clientes de prueba no tienen negocios, ni tarjetas fuera de la demo, ni billetera hasta que se siembra.
    db.prepare(`DELETE FROM businesses WHERE owner_id IN (${customers})`).bind(...CUSTOMER_EMAILS),
    db.prepare(`UPDATE cards SET user_id = NULL WHERE user_id IN (${customers})`).bind(...CUSTOMER_EMAILS),
    db.prepare(`DELETE FROM wallet_movements WHERE user_id IN (${customers})`).bind(...CUSTOMER_EMAILS),
    db.prepare(`DELETE FROM wallets WHERE user_id IN (${customers})`).bind(...CUSTOMER_EMAILS),
  ])
  if (c.env.WALLET_ENABLED === 'true') await ensureDemoCustomer(c.env, { reset: true })
  else await ensureDemo(c.env)
  return c.json({ ok: true })
})
