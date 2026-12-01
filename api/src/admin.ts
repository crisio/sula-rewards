import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { DEMO_EMAIL, type AppEnv, type Business, type Env, type User } from './env'
import { fail } from './errors'
import { logoUrl } from './logo'
import { VISIT_KINDS } from './games'
import { dailyStatement, fillDays, kpiStatement, newCustomersStatement, period, type Kpis } from './dashboard'

// Back office de ClinPays: el operador ve toda la red de comercios (no solo los suyos). Operadores = los correos de
// ADMIN_EMAILS y, con la demo abierta (DEMO_OPEN), la cuenta compartida de la demo. Cualquier otro recibe 403.

export function isOperator(env: Env, user: User) {
  const email = user.email.toLowerCase()
  const admins = (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return admins.includes(email) || (env.DEMO_OPEN === 'true' && email === DEMO_EMAIL)
}

export const adminRoutes = new Hono<AppEnv>()

adminRoutes.use(
  '*',
  createMiddleware<AppEnv>(async (c, next) => {
    if (!isOperator(c.env, c.var.user)) fail(403, 'No tienes acceso al back office')
    await next()
  }),
)

/**
 * Cada negocio con sus clientes, sus visitas y compras en [?1, ?2) y su último movimiento. Una sola pasada por los
 * movimientos (agrupados por negocio), no una subconsulta por negocio.
 */
const BUSINESS_STATS = `
  cs AS (SELECT p.business_id AS bid, COUNT(*) AS customers FROM cards k JOIN programs p ON p.id = k.program_id GROUP BY p.business_id),
  ps AS (SELECT business_id AS bid, COUNT(*) AS programs FROM programs GROUP BY business_id),
  ms AS (
    SELECT p.business_id AS bid,
      SUM(CASE WHEN m.kind IN ${VISIT_KINDS} AND m.created_at >= ?1 AND m.created_at < ?2 THEN 1 ELSE 0 END) AS visits,
      SUM(CASE WHEN m.kind = 'compra' AND m.created_at >= ?1 AND m.created_at < ?2 THEN COALESCE(m.purchase_cents, 0) ELSE 0 END) AS purchases_cents,
      MAX(m.created_at) AS last_activity
    FROM movements m JOIN cards k ON k.id = m.card_id JOIN programs p ON p.id = k.program_id GROUP BY p.business_id
  ),
  bs AS (
    SELECT b.id, b.name, b.slug, b.category, b.city, b.created_at, b.owner_id,
      COALESCE(ps.programs, 0) AS programs, COALESCE(cs.customers, 0) AS customers,
      COALESCE(ms.visits, 0) AS visits, COALESCE(ms.purchases_cents, 0) AS purchases_cents, ms.last_activity
    FROM businesses b LEFT JOIN ps ON ps.bid = b.id LEFT JOIN cs ON cs.bid = b.id LEFT JOIN ms ON ms.bid = b.id
  )`

const networkKpis = (k: Kpis) => ({
  businesses: k.businesses,
  active_businesses: k.active_businesses,
  new_businesses: k.new_businesses,
  customers: k.customers,
  new_customers: k.new_customers,
  visits: k.visits,
  purchases_cents: k.purchases_cents,
  rewards_redeemed: k.rewards_redeemed,
  promotions_active: k.promotions_active,
  balance_cents: k.balance_cents,
})

adminRoutes.get('/overview', async (c) => {
  const db = c.env.DB
  const p = period(c.req.query('days'))
  const [current, previous, daily, altas, byCategory, byCity, byType, top] = await db.batch([
    kpiStatement(db, null, p.from, p.to, p.today, true),
    kpiStatement(db, null, p.prevFrom, p.prevTo, p.prevLastDay, false),
    dailyStatement(db, null, p.from, p.to),
    newCustomersStatement(db, null, p.from, p.to),
    db
      .prepare(
        `WITH ${BUSINESS_STATS}
         SELECT COALESCE(category, 'Sin giro') AS category, COUNT(*) AS businesses, SUM(customers) AS customers, SUM(visits) AS visits,
           SUM(purchases_cents) AS purchases_cents
         FROM bs GROUP BY 1 ORDER BY visits DESC, businesses DESC, category`,
      )
      .bind(p.from, p.to),
    db
      .prepare(
        `WITH ${BUSINESS_STATS}
         SELECT city, COUNT(*) AS businesses, SUM(customers) AS customers FROM bs GROUP BY city ORDER BY customers DESC, businesses DESC, city`,
      )
      .bind(p.from, p.to),
    db
      .prepare(
        `WITH pc AS (SELECT program_id, COUNT(*) AS customers FROM cards GROUP BY program_id),
           pv AS (SELECT k.program_id, COUNT(*) AS visits FROM movements m JOIN cards k ON k.id = m.card_id
                  WHERE m.kind IN ${VISIT_KINDS} AND m.created_at >= ?1 AND m.created_at < ?2 GROUP BY k.program_id)
         SELECT p.type, COUNT(*) AS programs, COALESCE(SUM(pc.customers), 0) AS customers, COALESCE(SUM(pv.visits), 0) AS visits
         FROM programs p LEFT JOIN pc ON pc.program_id = p.id LEFT JOIN pv ON pv.program_id = p.id
         GROUP BY p.type ORDER BY visits DESC, customers DESC, p.type`,
      )
      .bind(p.from, p.to),
    db
      .prepare(
        `WITH ${BUSINESS_STATS}
         SELECT id, name, slug, category, city, customers, visits, purchases_cents, last_activity FROM bs
         ORDER BY visits DESC, purchases_cents DESC, customers DESC, name LIMIT 10`,
      )
      .bind(p.from, p.to),
  ])
  return c.json({
    days: p.days,
    kpis: networkKpis(current.results[0] as Kpis),
    previous: networkKpis(previous.results[0] as Kpis),
    daily: fillDays(p.list, daily.results as never[], altas.results as never[]),
    by_category: byCategory.results,
    by_city: byCity.results,
    by_program_type: byType.results,
    top_businesses: top.results,
  })
})

const SORTS: Record<string, string> = {
  visits: 'bs.visits DESC, bs.purchases_cents DESC',
  customers: 'bs.customers DESC, bs.visits DESC',
  purchases: 'bs.purchases_cents DESC, bs.visits DESC',
  recent: 'bs.created_at DESC',
}

// Todos los comercios de la red, con sus números de los últimos 30 días. q busca en nombre, enlace, giro, ciudad y
// correo del dueño.
adminRoutes.get('/businesses', async (c) => {
  const p = period('30')
  const q = (c.req.query('q') ?? '').trim().slice(0, 60).replace(/[%_]/g, '')
  const order = SORTS[c.req.query('sort') ?? ''] ?? SORTS.visits
  const { results } = await c.env.DB.prepare(
    `WITH ${BUSINESS_STATS}
     SELECT bs.id, bs.name, bs.slug, bs.category, bs.city, u.email AS owner_email, bs.created_at, bs.programs, bs.customers, bs.visits,
       bs.purchases_cents, bs.last_activity
     FROM bs JOIN users u ON u.id = bs.owner_id
     WHERE ?3 = '' OR bs.name LIKE ?4 OR bs.slug LIKE ?4 OR bs.category LIKE ?4 OR bs.city LIKE ?4 OR u.email LIKE ?4
     ORDER BY ${order}, bs.name LIMIT 200`,
  )
    .bind(p.from, p.to, q, `%${q}%`)
    .all()
  return c.json(results)
})

// Un comercio de la red: sus programas (con números de 30 días), promociones, últimos movimientos y su mes día por día.
adminRoutes.get('/businesses/:id', async (c) => {
  const db = c.env.DB
  const business = await db
    .prepare('SELECT b.*, u.email AS owner_email FROM businesses b JOIN users u ON u.id = b.owner_id WHERE b.id = ?')
    .bind(c.req.param('id'))
    .first<Business & { owner_email: string }>()
  if (!business) fail(404, 'No encontramos ese negocio')
  const p = period('30')
  const [programs, promotions, movements, daily] = await db.batch([
    db
      .prepare(
        `SELECT p.id, p.name, p.type, p.color, p.active,
           (SELECT COUNT(*) FROM cards k WHERE k.program_id = p.id) AS customers,
           (SELECT COUNT(*) FROM movements m JOIN cards k ON k.id = m.card_id
             WHERE k.program_id = p.id AND m.kind IN ${VISIT_KINDS} AND m.created_at >= ?2 AND m.created_at < ?3) AS visits,
           (SELECT COALESCE(SUM(m.purchase_cents), 0) FROM movements m JOIN cards k ON k.id = m.card_id
             WHERE k.program_id = p.id AND m.kind = 'compra' AND m.created_at >= ?2 AND m.created_at < ?3) AS purchases_cents
         FROM programs p WHERE p.business_id = ?1 ORDER BY p.created_at, p.rowid`,
      )
      .bind(business.id, p.from, p.to),
    db.prepare('SELECT id, title, body, ends_on, active FROM promotions WHERE business_id = ? ORDER BY created_at DESC').bind(business.id),
    db
      .prepare(
        `SELECT m.id, m.kind, k.customer_name, p.name AS program, m.stamps, m.points, m.cents, m.purchase_cents, m.created_at
         FROM movements m JOIN cards k ON k.id = m.card_id JOIN programs p ON p.id = k.program_id
         WHERE p.business_id = ? ORDER BY m.created_at DESC, m.rowid DESC LIMIT 20`,
      )
      .bind(business.id),
    dailyStatement(db, business.id, p.from, p.to),
  ])
  return c.json({
    business: {
      id: business.id,
      name: business.name,
      slug: business.slug,
      category: business.category,
      city: business.city,
      created_at: business.created_at,
      logo_url: logoUrl(new URL(c.req.url).origin, business),
      owner_email: business.owner_email,
    },
    programs: (programs.results as { active: number }[]).map((r) => ({ ...r, active: !!r.active })),
    promotions: (promotions.results as { active: number }[]).map((r) => ({ ...r, active: !!r.active })),
    movements: movements.results,
    daily: fillDays(p.list, daily.results as never[], []).map(({ day, visits, purchases_cents }) => ({ day, visits, purchases_cents })),
  })
})
