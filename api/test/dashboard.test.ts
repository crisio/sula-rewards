import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { act, call, login, newCard, setupProgram } from './helpers'

const DAY = 24 * 3600_000
const hnDay = (ms: number) => new Date(ms - 6 * 3600_000).toISOString().slice(0, 10)
const TEN_DAYS_AGO = () => new Date(Date.now() - 10 * DAY).toISOString()

/**
 * Un negocio con dos programas y movimientos conocidos. Hoy: A compra L 100 y L 300 y canjea; B compra L 50; C compra
 * L 200 (L 10 de cashback) y usa L 4. Hace 10 días: D se dio de alta y compró L 100 (L 5 de cashback).
 */
async function setupBusiness(email: string) {
  const { token, business, program: puntos } = await setupProgram(email, { type: 'puntos', name: 'Puntos', points_per_100: 10, reward_points: 20, reward: 'Postre' })
  const cashback = (await call(`/businesses/${business.id}/programs`, { method: 'POST', token, json: { type: 'cashback', name: 'Cashback', cashback_bp: 500 } })).data
  const a = await newCard(token, puntos.id, { customer_name: 'Andrea Paz' })
  const b = await newCard(token, puntos.id, { customer_name: 'Carlos Rivera' })
  const c = await newCard(token, cashback.id, { customer_name: 'Daniela Castro' })
  const d = await newCard(token, cashback.id, { customer_name: 'Kevin Martínez' })
  await act(token, a, { action: 'compra', amount_cents: 10_000 })
  await act(token, a, { action: 'compra', amount_cents: 30_000 })
  expect((await act(token, a, { action: 'canje' })).status).toBe(200)
  await act(token, b, { action: 'compra', amount_cents: 5_000 })
  await act(token, c, { action: 'compra', amount_cents: 20_000 })
  expect((await act(token, c, { action: 'uso', amount_cents: 400 })).status).toBe(200)
  await act(token, d, { action: 'compra', amount_cents: 10_000 })
  await env.DB.batch([
    env.DB.prepare('UPDATE movements SET created_at = ? WHERE card_id = ?').bind(TEN_DAYS_AGO(), d),
    env.DB.prepare('UPDATE cards SET created_at = ? WHERE id = ?').bind(TEN_DAYS_AGO(), d),
  ])
  return { token, business, puntos, cashback, cards: { a, b, c, d } }
}

describe('tablero del comercio (GET /businesses/:id/dashboard)', () => {
  it('cuenta clientes, visitas, compras, canjes y saldo del periodo y del anterior', async () => {
    const { token, business, puntos, cashback, cards } = await setupBusiness('tablero@test.hn')
    const res = await call(`/businesses/${business.id}/dashboard?days=7`, { token })
    expect(res.status).toBe(200)
    const today = hnDay(Date.now())
    expect(res.data.days).toBe(7)
    expect(res.data.since).toBe(hnDay(Date.now() - 6 * DAY))
    expect(res.data.kpis).toEqual({
      customers: 4,
      new_customers: 3,
      active_customers: 3,
      visits: 4,
      purchases_cents: 65_000,
      avg_ticket_cents: 16_250,
      rewards_redeemed: 1,
      balance_cents: 1_100,
      repeat_rate: 0.333,
    })
    expect(res.data.previous).toEqual({
      customers: 1,
      new_customers: 1,
      active_customers: 1,
      visits: 1,
      purchases_cents: 10_000,
      avg_ticket_cents: 10_000,
      rewards_redeemed: 0,
      balance_cents: 500,
      repeat_rate: 0,
    })

    // Todos los días, con ceros donde no hubo nada.
    expect(res.data.daily).toHaveLength(7)
    expect(res.data.daily[0].day).toBe(res.data.since)
    expect(res.data.daily[6]).toEqual({ day: today, visits: 4, new_customers: 3, purchases_cents: 65_000 })
    for (const d of res.data.daily.slice(0, 6)) expect(d).toEqual({ day: d.day, visits: 0, new_customers: 0, purchases_cents: 0 })

    expect(res.data.by_program).toEqual([
      { id: puntos.id, name: 'Puntos', type: 'puntos', color: expect.any(String), customers: 2, visits: 3, purchases_cents: 45_000 },
      { id: cashback.id, name: 'Cashback', type: 'cashback', color: expect.any(String), customers: 2, visits: 1, purchases_cents: 20_000 },
    ])
    expect(res.data.top_customers[0]).toEqual({ card_id: cards.a, name: 'Andrea Paz', program: 'Puntos', visits: 2, purchases_cents: 40_000 })
    expect(res.data.top_customers).toHaveLength(3)
    expect(res.data.weekday).toHaveLength(7)
    const weekday = new Date(Date.parse(`${today}T12:00:00Z`)).getUTCDay()
    expect(res.data.weekday.map((w: { weekday: number }) => w.weekday)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(res.data.weekday[weekday].visits).toBe(4)
    expect(res.data.weekday.reduce((a: number, w: { visits: number }) => a + w.visits, 0)).toBe(4)

    // Con 30 días entra lo de hace 10 días.
    const month = await call(`/businesses/${business.id}/dashboard?days=30`, { token })
    expect(month.data.daily).toHaveLength(30)
    expect(month.data.kpis).toMatchObject({ customers: 4, new_customers: 4, active_customers: 4, visits: 5, purchases_cents: 75_000 })
    const tenDaysAgo = month.data.daily.find((d: { day: string }) => d.day === hnDay(Date.now() - 10 * DAY))
    expect(tenDaysAgo).toEqual({ day: tenDaysAgo.day, visits: 1, new_customers: 1, purchases_cents: 10_000 })
    expect((await call(`/businesses/${business.id}/dashboard?days=90`, { token })).data.daily).toHaveLength(90)
    expect((await call(`/businesses/${business.id}/dashboard?days=12`, { token })).data.days).toBe(30)
    expect((await call(`/businesses/${business.id}/dashboard`, { token })).data.days).toBe(30)
  })

  it('solo el dueño lo ve', async () => {
    const { business } = await setupProgram('tablero-dueno@test.hn', { type: 'sellos', name: 'Café', stamps_goal: 8, reward: 'Café' })
    const other = await login('tablero-otro@test.hn')
    expect((await call(`/businesses/${business.id}/dashboard`, { token: other })).status).toBe(404)
    expect((await call(`/businesses/${business.id}/dashboard`)).status).toBe(401)
  })
})

describe('back office (/admin)', () => {
  it('solo operadores: ADMIN_EMAILS (o la cuenta demo con DEMO_OPEN)', async () => {
    const token = await login('cualquiera@test.hn')
    for (const path of ['/admin/overview', '/admin/businesses', '/admin/businesses/x']) {
      const res = await call(path, { token })
      expect(res.status).toBe(403)
      expect(res.data.error).toBe('No tienes acceso al back office')
      expect((await call(path, { token, env: { DEMO_OPEN: 'true' } })).status).toBe(403)
    }
    expect((await call('/admin/overview')).status).toBe(401)
    const admin = { ADMIN_EMAILS: 'otra@clinpays.hn, Cualquiera@test.hn' }
    expect((await call('/admin/overview', { token, env: admin })).status).toBe(200)
    expect((await call('/admin/businesses/no-existe', { token, env: admin })).status).toBe(404)
  })

  it('suma toda la red: KPI, días, giros, ciudades, tipos y comercios', async () => {
    const opEnv = { ADMIN_EMAILS: 'operador@clinpays.hn' }
    const op = await login('operador@clinpays.hn')
    const before = (await call('/admin/overview?days=7', { token: op, env: opEnv })).data
    const { business, puntos } = await setupBusiness('red@test.hn')
    const res = await call('/admin/overview?days=7', { token: op, env: opEnv })
    expect(res.status).toBe(200)
    const o = res.data
    expect(o.days).toBe(7)
    const delta = (k: string) => o.kpis[k] - before.kpis[k]
    expect(delta('businesses')).toBe(1)
    expect(delta('new_businesses')).toBe(1)
    expect(delta('customers')).toBe(4)
    expect(delta('new_customers')).toBe(3)
    expect(delta('visits')).toBe(4)
    expect(delta('purchases_cents')).toBe(65_000)
    expect(delta('rewards_redeemed')).toBe(1)
    expect(delta('balance_cents')).toBe(1_100)
    expect(o.kpis.active_businesses).toBeGreaterThanOrEqual(1)
    expect(o.kpis.promotions_active).toBe(before.kpis.promotions_active)
    expect(o.previous.purchases_cents - before.previous.purchases_cents).toBe(10_000)
    expect(Object.keys(o.kpis).sort()).toEqual(
      ['active_businesses', 'balance_cents', 'businesses', 'customers', 'new_businesses', 'new_customers', 'promotions_active', 'purchases_cents', 'rewards_redeemed', 'visits'].sort(),
    )

    expect(o.daily).toHaveLength(7)
    expect(o.daily[6].day).toBe(hnDay(Date.now()))
    expect(o.daily[6].visits - before.daily[6].visits).toBe(4)
    expect(o.daily[6].active_businesses).toBeGreaterThanOrEqual(1)
    expect(o.daily.reduce((a: number, d: { visits: number }) => a + d.visits, 0)).toBe(o.kpis.visits)

    // Las tablas por giro, ciudad y tipo suman lo mismo que los KPI.
    const sum = (rows: Record<string, number>[], key: string) => rows.reduce((a, r) => a + r[key], 0)
    expect(sum(o.by_category, 'businesses')).toBe(o.kpis.businesses)
    expect(sum(o.by_category, 'visits')).toBe(o.kpis.visits)
    expect(sum(o.by_category, 'purchases_cents')).toBe(o.kpis.purchases_cents)
    expect(sum(o.by_city, 'customers')).toBe(o.kpis.customers)
    expect(sum(o.by_program_type, 'visits')).toBe(o.kpis.visits)
    expect(o.by_program_type.find((t: { type: string }) => t.type === 'cashback')).toBeTruthy()
    const top = o.top_businesses.find((b: { id: string }) => b.id === business.id)
    expect(top).toMatchObject({ name: business.name, slug: business.slug, category: 'Cafetería', city: 'San Pedro Sula', customers: 4, visits: 4, purchases_cents: 65_000 })
    expect(top.last_activity).toEqual(expect.any(String))

    // La lista de comercios, con búsqueda y orden.
    const list = await call('/admin/businesses?q=red@test&sort=purchases', { token: op, env: opEnv })
    expect(list.data).toEqual([
      {
        id: business.id,
        name: business.name,
        slug: business.slug,
        category: 'Cafetería',
        city: 'San Pedro Sula',
        owner_email: 'red@test.hn',
        created_at: expect.any(String),
        programs: 2,
        customers: 4,
        visits: 5,
        purchases_cents: 75_000,
        last_activity: expect.any(String),
      },
    ])
    for (const sort of ['visits', 'customers', 'purchases', 'recent']) {
      expect((await call(`/admin/businesses?sort=${sort}`, { token: op, env: opEnv })).data.length).toBeGreaterThanOrEqual(1)
    }
    const recent = (await call('/admin/businesses?sort=recent', { token: op, env: opEnv })).data
    expect(recent[0].id).toBe(business.id)

    // El detalle de un comercio.
    const detail = await call(`/admin/businesses/${business.id}`, { token: op, env: opEnv })
    expect(detail.status).toBe(200)
    expect(detail.data.business).toEqual({
      id: business.id,
      name: business.name,
      slug: business.slug,
      category: 'Cafetería',
      city: 'San Pedro Sula',
      created_at: expect.any(String),
      logo_url: null,
      owner_email: 'red@test.hn',
    })
    expect(detail.data.programs[0]).toEqual({ id: puntos.id, name: 'Puntos', type: 'puntos', color: expect.any(String), active: true, customers: 2, visits: 3, purchases_cents: 45_000 })
    expect(detail.data.promotions).toEqual([])
    expect(detail.data.movements.length).toBe(11)
    expect(detail.data.movements[0]).toEqual({
      id: expect.any(String),
      kind: expect.any(String),
      customer_name: expect.any(String),
      program: expect.any(String),
      stamps: 0,
      points: expect.any(Number),
      cents: expect.any(Number),
      purchase_cents: detail.data.movements[0].purchase_cents,
      created_at: expect.any(String),
    })
    expect(detail.data.daily).toHaveLength(30)
    expect(detail.data.daily[29]).toEqual({ day: hnDay(Date.now()), visits: 4, purchases_cents: 65_000 })
  })
})
