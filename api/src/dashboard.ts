import { Hono } from 'hono'
import type { AppEnv } from './env'
import { ownedBusiness } from './access'
import { VISIT_KINDS } from './games'
import { todayInHonduras } from './promotions'

// Tablero del comercio (GET /businesses/:id/dashboard) y las cuentas que comparte con el back office (src/admin.ts).
// Los días son de Honduras (UTC−6): el día D va de D 06:00 UTC a D+1 06:00 UTC. Una visita es un movimiento «sello»
// o «compra»; un canje, un movimiento «canje». El dinero va en centavos.

const DAY = 24 * 60 * 60_000

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)

/** Cuándo empieza un día de Honduras, en el formato de created_at (ISO en UTC). */
export const dayStart = (day: string) => `${day}T06:00:00.000Z`

export interface Period {
  days: number
  /** Primer día del periodo (AAAA-MM-DD); el último es hoy. */
  since: string
  today: string
  /** Lista de los días del periodo, del más viejo a hoy. */
  list: string[]
  /** [from, to) del periodo y del anterior, en ISO. */
  from: string
  to: string
  prevFrom: string
  prevTo: string
  prevLastDay: string
}

/** Los últimos `days` días contando hoy (7, 30 o 90; otro valor = 30) y el periodo anterior del mismo largo. */
export function period(raw: string | undefined, now = Date.now()): Period {
  const n = Number(raw)
  const days = [7, 30, 90].includes(n) ? n : 30
  const today = todayInHonduras(now)
  const since = addDays(today, -(days - 1))
  const prevSince = addDays(since, -days)
  return {
    days,
    since,
    today,
    list: Array.from({ length: days }, (_, i) => addDays(since, i)),
    from: dayStart(since),
    to: dayStart(addDays(today, 1)),
    prevFrom: dayStart(prevSince),
    prevTo: dayStart(since),
    prevLastDay: addDays(since, -1),
  }
}

/** Movimientos de un negocio (?1 = su id) o de toda la red (?1 = NULL), entre ?2 y ?3. */
const scope = (businessId: string | null) => (businessId ? 'p.business_id = ?1' : '?1 IS NULL')
const MOVES = 'FROM movements m JOIN cards k ON k.id = m.card_id JOIN programs p ON p.id = k.program_id'
const CARDS = 'FROM cards k JOIN programs p ON p.id = k.program_id'

export interface Kpis {
  customers: number
  new_customers: number
  active_customers: number
  repeat_customers: number
  visits: number
  purchases_cents: number
  purchases: number
  rewards_redeemed: number
  balance_cents: number
  businesses: number
  new_businesses: number
  active_businesses: number
  promotions_active: number
}

/**
 * Los números de un periodo [from, to). `current` = el periodo que termina hoy: el saldo es el de las tarjetas; en el
 * anterior, la suma de los movimientos hasta ese momento (cuadran: cada movimiento lleva lo que sumó o restó).
 */
export function kpiStatement(db: D1Database, businessId: string | null, from: string, to: string, lastDay: string, current: boolean) {
  const where = scope(businessId)
  const network = businessId
    ? '0 AS businesses, 0 AS new_businesses, 0 AS promotions_active'
    : `(SELECT COUNT(*) FROM businesses WHERE created_at < ?3) AS businesses,
       (SELECT COUNT(*) FROM businesses WHERE created_at >= ?2 AND created_at < ?3) AS new_businesses,
       (SELECT COUNT(*) FROM promotions WHERE active = 1 AND created_at < ?3 AND (ends_on IS NULL OR ends_on >= ?4)) AS promotions_active`
  const balance = current
    ? `(SELECT COALESCE(SUM(k.balance_cents), 0) ${CARDS} WHERE ${where})`
    : `(SELECT COALESCE(SUM(m.cents), 0) ${MOVES} WHERE ${where} AND m.created_at < ?3)`
  return db
    .prepare(
      `WITH w AS (
         SELECT m.card_id, m.kind, m.purchase_cents, p.business_id ${MOVES}
         WHERE ${where} AND m.created_at >= ?2 AND m.created_at < ?3
       ), v AS (SELECT card_id, COUNT(*) AS n FROM w WHERE kind IN ${VISIT_KINDS} GROUP BY card_id)
       SELECT
         (SELECT COUNT(*) ${CARDS} WHERE ${where} AND k.created_at < ?3) AS customers,
         (SELECT COUNT(*) ${CARDS} WHERE ${where} AND k.created_at >= ?2 AND k.created_at < ?3) AS new_customers,
         (SELECT COUNT(*) FROM v) AS active_customers,
         (SELECT COUNT(*) FROM v WHERE n >= 2) AS repeat_customers,
         (SELECT COALESCE(SUM(n), 0) FROM v) AS visits,
         (SELECT COALESCE(SUM(purchase_cents), 0) FROM w WHERE kind = 'compra') AS purchases_cents,
         (SELECT COUNT(*) FROM w WHERE kind = 'compra' AND purchase_cents IS NOT NULL) AS purchases,
         (SELECT COUNT(*) FROM w WHERE kind = 'canje') AS rewards_redeemed,
         (SELECT COUNT(DISTINCT business_id) FROM w WHERE kind IN ${VISIT_KINDS}) AS active_businesses,
         ${balance} AS balance_cents,
         ${network}`,
    )
    // D1 pide exactamente los valores que usa la sentencia: ?4 solo está en la de la red.
    .bind(...(businessId ? [businessId, from, to] : [null, from, to, lastDay]))
}

/** Por día de Honduras: visitas, compras y negocios con visitas. */
export function dailyStatement(db: D1Database, businessId: string | null, from: string, to: string) {
  return db
    .prepare(
      `SELECT date(m.created_at, '-6 hours') AS day,
         SUM(CASE WHEN m.kind IN ${VISIT_KINDS} THEN 1 ELSE 0 END) AS visits,
         COALESCE(SUM(CASE WHEN m.kind = 'compra' THEN m.purchase_cents END), 0) AS purchases_cents,
         COUNT(DISTINCT CASE WHEN m.kind IN ${VISIT_KINDS} THEN p.business_id END) AS active_businesses
       ${MOVES} WHERE ${scope(businessId)} AND m.created_at >= ?2 AND m.created_at < ?3 GROUP BY day`,
    )
    .bind(businessId, from, to)
}

/** Altas de tarjetas por día de Honduras. */
export function newCustomersStatement(db: D1Database, businessId: string | null, from: string, to: string) {
  return db
    .prepare(`SELECT date(k.created_at, '-6 hours') AS day, COUNT(*) AS n ${CARDS} WHERE ${scope(businessId)} AND k.created_at >= ?2 AND k.created_at < ?3 GROUP BY day`)
    .bind(businessId, from, to)
}

type DailyRow = { day: string; visits: number; purchases_cents: number; active_businesses: number }

/** Todos los días del periodo, con ceros donde no hubo nada. */
export function fillDays(list: string[], moves: DailyRow[], altas: { day: string; n: number }[]) {
  const byDay = new Map(moves.map((r) => [r.day, r]))
  const newByDay = new Map(altas.map((r) => [r.day, r.n]))
  return list.map((day) => ({
    day,
    visits: byDay.get(day)?.visits ?? 0,
    new_customers: newByDay.get(day) ?? 0,
    purchases_cents: byDay.get(day)?.purchases_cents ?? 0,
    active_businesses: byDay.get(day)?.active_businesses ?? 0,
  }))
}

const ratio = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 1000 : 0)

/** Los KPI del tablero del comercio. */
export const businessKpis = (k: Kpis) => ({
  customers: k.customers,
  new_customers: k.new_customers,
  active_customers: k.active_customers,
  visits: k.visits,
  purchases_cents: k.purchases_cents,
  avg_ticket_cents: k.purchases ? Math.round(k.purchases_cents / k.purchases) : 0,
  rewards_redeemed: k.rewards_redeemed,
  balance_cents: k.balance_cents,
  repeat_rate: ratio(k.repeat_customers, k.active_customers),
})

export const dashboardRoutes = new Hono<AppEnv>()

dashboardRoutes.get('/:id/dashboard', async (c) => {
  const business = await ownedBusiness(c, c.req.param('id'))
  const db = c.env.DB
  const p = period(c.req.query('days'))
  const id = business.id
  const [current, previous, daily, altas, byProgram, top, weekday] = await db.batch([
    kpiStatement(db, id, p.from, p.to, p.today, true),
    kpiStatement(db, id, p.prevFrom, p.prevTo, p.prevLastDay, false),
    dailyStatement(db, id, p.from, p.to),
    newCustomersStatement(db, id, p.from, p.to),
    db
      .prepare(
        `SELECT p.id, p.name, p.type, p.color,
           (SELECT COUNT(*) FROM cards k WHERE k.program_id = p.id) AS customers,
           (SELECT COUNT(*) FROM movements m JOIN cards k ON k.id = m.card_id
             WHERE k.program_id = p.id AND m.kind IN ${VISIT_KINDS} AND m.created_at >= ?2 AND m.created_at < ?3) AS visits,
           (SELECT COALESCE(SUM(m.purchase_cents), 0) FROM movements m JOIN cards k ON k.id = m.card_id
             WHERE k.program_id = p.id AND m.kind = 'compra' AND m.created_at >= ?2 AND m.created_at < ?3) AS purchases_cents
         FROM programs p WHERE p.business_id = ?1 ORDER BY p.created_at, p.rowid`,
      )
      .bind(id, p.from, p.to),
    db
      .prepare(
        `SELECT k.id AS card_id, k.customer_name AS name, p.name AS program, COUNT(*) AS visits, COALESCE(SUM(m.purchase_cents), 0) AS purchases_cents
         ${MOVES} WHERE p.business_id = ?1 AND m.kind IN ${VISIT_KINDS} AND m.created_at >= ?2 AND m.created_at < ?3
         GROUP BY k.id ORDER BY visits DESC, purchases_cents DESC, k.customer_name LIMIT 10`,
      )
      .bind(id, p.from, p.to),
    db
      .prepare(
        `SELECT CAST(strftime('%w', m.created_at, '-6 hours') AS INTEGER) AS weekday, COUNT(*) AS visits
         ${MOVES} WHERE p.business_id = ?1 AND m.kind IN ${VISIT_KINDS} AND m.created_at >= ?2 AND m.created_at < ?3 GROUP BY weekday`,
      )
      .bind(id, p.from, p.to),
  ])
  const byWeekday = new Map((weekday.results as { weekday: number; visits: number }[]).map((r) => [r.weekday, r.visits]))
  return c.json({
    days: p.days,
    since: p.since,
    kpis: businessKpis(current.results[0] as Kpis),
    previous: businessKpis(previous.results[0] as Kpis),
    daily: fillDays(p.list, daily.results as DailyRow[], altas.results as { day: string; n: number }[]).map(({ active_businesses: _, ...d }) => d),
    by_program: byProgram.results,
    top_customers: top.results,
    weekday: Array.from({ length: 7 }, (_, i) => ({ weekday: i, visits: byWeekday.get(i) ?? 0 })),
  })
})
