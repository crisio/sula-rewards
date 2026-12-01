import { Hono } from 'hono'
import { DEMO_EMAIL, USER_COLUMNS, type AppEnv, type Env, type User } from './env'
import { createSession } from './auth'
import { fail } from './errors'
import { slugify } from './businesses'
import { DEMO_BUSINESSES, NETWORK_BUSINESSES, pickSlugs, runSeed, SAMPLE_PHONE, type SeedPlan } from './demo'

// Demo abierta de ClinPays Rewards: cualquiera entra sin registrarse a una cuenta compartida (DEMO_EMAIL) con los 3
// comercios de ejemplo, y hay una red de 6 comercios más de dueños ficticios para el back office. Solo con
// DEMO_OPEN = "true" (vars de env.clinpays); sin ella estas rutas responden 404.
//   POST /demo/session  (sin sesión)          → { token, user }
//   GET  /demo/info     (sin sesión)          → { join_slug, card_id }
//   POST /demo/reset    (la cuenta de la demo) → { ok: true }

export const DEMO_NAME = 'Demo ClinPays'
const NETWORK_EMAILS = NETWORK_BUSINESSES.map((_, i) => `red-${i + 1}@demo.invalid`)
const ALL_EMAILS = [DEMO_EMAIL, ...NETWORK_EMAILS]

const isOpen = (env: Env) => env.DEMO_OPEN === 'true'
export const isDemoAccount = (user: Pick<User, 'email'>) => user.email.toLowerCase() === DEMO_EMAIL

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

export const demoOpenRoutes = new Hono<AppEnv>()

demoOpenRoutes.post('/session', async (c) => {
  if (!isOpen(c.env)) fail(404, 'No encontrado')
  const user = await ensureDemo(c.env)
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

// Volver a empezar: borra lo que la gente hizo en la demo (comercios, clientes, jugadas, la red) y la siembra de nuevo.
demoOpenRoutes.post('/reset', async (c) => {
  if (!isOpen(c.env)) fail(404, 'No encontrado')
  const user = c.var.user
  if (!isDemoAccount(user)) fail(403, 'Solo la cuenta de demostración puede reiniciar la demo')
  const db = c.env.DB
  await db.batch([
    db.prepare('DELETE FROM businesses WHERE owner_id = ?').bind(user.id),
    db.prepare(`DELETE FROM users WHERE email IN (${NETWORK_EMAILS.map(() => '?').join(', ')})`).bind(...NETWORK_EMAILS),
    db.prepare('UPDATE cards SET user_id = NULL WHERE user_id = ?').bind(user.id),
    db.prepare('UPDATE users SET full_name = ?, phone = NULL WHERE id = ?').bind(DEMO_NAME, user.id),
  ])
  await ensureDemo(c.env)
  return c.json({ ok: true })
})
