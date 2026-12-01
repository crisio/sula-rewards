import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { call, login } from './helpers'

// Demo abierta de ClinPays Rewards (src/demoOpen.ts): solo con DEMO_OPEN = "true".
const OPEN = { DEMO_OPEN: 'true' }
const DEMO_EMAIL = 'demo@demo.invalid'

async function demoSession() {
  const res = await call('/demo/session', { method: 'POST', env: OPEN })
  expect(res.status).toBe(200)
  return res.data as { token: string; user: { id: string; email: string; full_name: string } }
}

const businessesOf = async (token: string) => (await call('/businesses', { token })).data as { id: string; name: string; slug: string }[]

describe('demo abierta', () => {
  it('sin DEMO_OPEN las rutas no existen (404)', async () => {
    expect((await call('/demo/session', { method: 'POST' })).status).toBe(404)
    expect((await call('/demo/info')).status).toBe(404)
    const token = await login('demo-cerrada@test.hn')
    expect((await call('/demo/reset', { method: 'POST', token })).status).toBe(404)
    // Con DEMO_SEED pero sin DEMO_OPEN, tampoco.
    expect((await call('/demo/session', { method: 'POST', env: { DEMO_SEED: 'true' } })).status).toBe(404)
  })

  it('POST /demo/session con la base vacía siembra la demo rápido y abre una sesión', async () => {
    const t0 = Date.now()
    const { token, user } = await demoSession()
    const ms = Date.now() - t0
    console.log(`POST /demo/session con la base vacía: ${ms} ms`)
    expect(ms).toBeLessThan(3000)
    expect(user.email).toBe(DEMO_EMAIL)
    expect(user.full_name).toBe('Demo ClinPays')
    expect((await call('/me', { token })).data.email).toBe(DEMO_EMAIL)

    const businesses = await businessesOf(token)
    expect(businesses.map((b) => b.name)).toEqual(['Café La Ceiba', 'Restaurante El Fogón', 'Farmacia La Esperanza'])
    for (const b of businesses) {
      const programs = (await call(`/businesses/${b.id}/programs`, { token })).data as { cards: number; type: string }[]
      for (const p of programs) {
        // 20 a 30 clientes por programa (Café La Ceiba suma la tarjeta de ejemplo y la de la cuenta).
        expect(p.cards).toBeGreaterThanOrEqual(20)
        expect(p.cards).toBeLessThanOrEqual(32)
      }
      // Una ruleta en cada comercio; Café La Ceiba además tiene la rifa navideña.
      const games = (await call(`/businesses/${b.id}/games`, { token })).data as { type: string; name: string; prizes: { label: string; losing: boolean }[]; stats: { plays: number }; draw_on: string | null; prize: string | null }[]
      const ruleta = games.find((g) => g.type === 'ruleta')!
      expect(ruleta.name).toBe('Ruleta de la suerte')
      expect(ruleta.prizes.map((p) => p.label)).toEqual(['Café gratis', '10 % de descuento', 'Sigue intentando', 'Postre gratis', '2×1 en tu próxima visita', 'Sigue intentando'])
      expect(ruleta.prizes.filter((p) => p.losing)).toHaveLength(2)
      expect(ruleta.stats.plays).toBeGreaterThan(0)
      if (b.name === 'Café La Ceiba') {
        const rifa = games.find((g) => g.type === 'rifa')!
        // El sorteo es el 20 de diciembre (el de este año, o el del próximo si ya pasó).
        const today = new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
        const year = Number(today.slice(0, 4))
        expect(rifa).toMatchObject({ name: 'Rifa navideña', prize: 'Canasta navideña', draw_on: today <= `${year}-12-20` ? `${year}-12-20` : `${year + 1}-12-20` })
      } else expect(games).toHaveLength(1)
    }

    // La red: 6 comercios más, de dueños ficticios, en tres ciudades.
    const list = await call('/admin/businesses', { token, env: OPEN })
    expect(list.status).toBe(200)
    const names = list.data.map((b: { name: string }) => b.name)
    for (const name of ['Pizzería Napoli', 'Boutique Amaranto', 'Colegio Bilingüe del Valle', 'Inmobiliaria Río Blanco', 'Seguros del Norte', 'Súper La Colonia Express']) {
      expect(names).toContain(name)
    }
    expect(list.data.find((b: { name: string }) => b.name === 'Pizzería Napoli').owner_email).toBe('red-1@demo.invalid')
    const overview = await call('/admin/overview?days=90', { token, env: OPEN })
    expect(overview.data.kpis.businesses).toBe(9)
    expect(overview.data.by_city.map((c: { city: string }) => c.city).sort()).toEqual(['La Ceiba', 'San Pedro Sula', 'Tegucigalpa'])
    expect(overview.data.kpis.new_businesses).toBeGreaterThanOrEqual(2)

    // La pestaña Tarjetas de la cuenta no sale vacía.
    expect((await call('/wallet', { token })).data).toHaveLength(1)

    // Abrirla otra vez no siembra de nuevo.
    const again = await demoSession()
    expect(again.user.id).toBe(user.id)
    expect(await businessesOf(again.token)).toHaveLength(3)
  })

  it('los datos cuadran: saldos con movimientos, nada en el futuro, jugadas ≤ visitas, más visitas en fin de semana', async () => {
    const { token } = await demoSession()
    const now = new Date().toISOString()
    const db = env.DB
    const mismatched = await db
      .prepare(
        `SELECT COUNT(*) AS n FROM cards k WHERE k.balance_cents != (SELECT COALESCE(SUM(cents), 0) FROM movements WHERE card_id = k.id)
           OR k.points != (SELECT COALESCE(SUM(points), 0) FROM movements WHERE card_id = k.id)
           OR k.rewards != (SELECT COALESCE(SUM(rewards), 0) FROM movements WHERE card_id = k.id)
           OR k.balance_cents < 0 OR k.points < 0 OR k.rewards < 0`,
      )
      .first<number>('n')
    expect(mismatched).toBe(0)
    const future = await db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM movements WHERE created_at > ?1) + (SELECT COUNT(*) FROM cards WHERE created_at > ?1)
           + (SELECT COUNT(*) FROM game_plays WHERE created_at > ?1 OR redeemed_at > ?1) + (SELECT COUNT(*) FROM promotions WHERE created_at > ?1)
           + (SELECT COUNT(*) FROM games WHERE created_at > ?1) + (SELECT COUNT(*) FROM businesses WHERE created_at > ?1) AS n`,
      )
      .bind(now)
      .first<number>('n')
    expect(future).toBe(0)
    const overPlayed = await db
      .prepare(
        `SELECT COUNT(*) AS n FROM (SELECT gp.game_id, gp.card_id, COUNT(*) AS plays, g.created_at FROM game_plays gp JOIN games g ON g.id = gp.game_id GROUP BY gp.game_id, gp.card_id) x
         WHERE x.plays > (SELECT COUNT(*) FROM movements m WHERE m.card_id = x.card_id AND m.kind IN ('sello', 'compra') AND m.created_at >= x.created_at)`,
      )
      .first<number>('n')
    expect(overPlayed).toBe(0)
    // Hay canjes y usos de saldo.
    const kinds = await db.prepare("SELECT kind, COUNT(*) AS n FROM movements GROUP BY kind").all<{ kind: string; n: number }>()
    const byKind = Object.fromEntries(kinds.results.map((r) => [r.kind, r.n]))
    expect(byKind.canje).toBeGreaterThan(0)
    expect(byKind.uso).toBeGreaterThan(0)

    // 90 días de historial, con más visitas en sábado y domingo que entre semana.
    const cafe = (await businessesOf(token)).find((b) => b.name === 'Café La Ceiba')!
    const dash = await call(`/businesses/${cafe.id}/dashboard?days=90`, { token })
    expect(dash.data.daily).toHaveLength(90)
    const w = dash.data.weekday.map((d: { visits: number }) => d.visits)
    expect((w[0] + w[6]) / 2).toBeGreaterThan((w[1] + w[2] + w[3] + w[4]) / 4)
    expect(dash.data.daily.filter((d: { visits: number }) => d.visits > 0).length).toBeGreaterThan(60)
  })

  it('GET /demo/info: el enlace de Café La Ceiba y una tarjeta con historial y vueltas de ruleta', async () => {
    const info = await call('/demo/info', { env: OPEN })
    expect(info.status).toBe(200)
    const business = await call(`/public/b/${info.data.join_slug}`)
    expect(business.data.name).toBe('Café La Ceiba')

    const card = await call(`/public/cards/${info.data.card_id}`)
    expect(card.data.business.name).toBe('Café La Ceiba')
    // La tarjeta de la demo lleva su diseño (íconos de café, fondo con círculos, «Miembro»)
    expect(card.data.program.design).toMatchObject({ stampIcon: 'cafe', pattern: 'circulos', memberLabel: 'Miembro' })
    const games = (await call(`/public/cards/${info.data.card_id}/games`)).data
    const ruleta = games.find((g: { type: string }) => g.type === 'ruleta')
    const rifa = games.find((g: { type: string }) => g.type === 'rifa')
    expect(ruleta.spins).toBeGreaterThan(0)
    expect(ruleta.prizes).toHaveLength(6)
    expect(rifa.tickets).toBeGreaterThan(0)
    expect(rifa.winner).toBeNull()

    const spin = await call(`/public/cards/${info.data.card_id}/games/${ruleta.id}/spin`, { method: 'POST' })
    expect(spin.status).toBe(200)
    expect(spin.data.spins).toBe(ruleta.spins - 1)
    expect(ruleta.prizes[spin.data.index].id).toBe(spin.data.prize.id)
  })

  it('POST /demo/reset: solo la cuenta demo; borra lo que hicieron y vuelve a sembrar', async () => {
    const { token, user } = await demoSession()
    const other = await login('no-demo@test.hn')
    expect((await call('/demo/reset', { method: 'POST', token: other, env: OPEN })).status).toBe(403)

    const extra = await call('/businesses', { method: 'POST', token, json: { name: 'Mi negocio de prueba' } })
    expect(extra.status).toBe(201)
    await call('/me', { method: 'PATCH', token, json: { full_name: 'Alguien cambió el nombre' } })
    const before = await call('/admin/overview', { token, env: OPEN })

    const reset = await call('/demo/reset', { method: 'POST', token, env: OPEN })
    expect(reset.status).toBe(200)
    expect(reset.data).toEqual({ ok: true })
    const after = await businessesOf(token) // la misma sesión sigue
    expect(after.map((b) => b.name)).toEqual(['Café La Ceiba', 'Restaurante El Fogón', 'Farmacia La Esperanza'])
    expect((await call('/me', { token })).data).toMatchObject({ id: user.id, full_name: 'Demo ClinPays' })
    const overview = await call('/admin/overview', { token, env: OPEN })
    expect(overview.data.kpis.businesses).toBe(before.data.kpis.businesses - 1)
    const info = await call('/demo/info', { env: OPEN })
    expect(after.find((b) => b.name === 'Café La Ceiba')!.slug).toBe(info.data.join_slug)
  })

  it('dos personas abren la demo a la vez con la base vacía: se siembra una sola vez', async () => {
    // La base de este archivo se comparte entre pruebas: se vacía la demo a mano.
    await env.DB.prepare("DELETE FROM users WHERE email LIKE '%@demo.invalid'").run()
    const [a, b] = await Promise.all([demoSession(), demoSession()])
    expect(a.user.id).toBe(b.user.id)
    expect(await businessesOf(a.token)).toHaveLength(3)
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM businesses b JOIN users u ON u.id = b.owner_id WHERE u.email LIKE '%@demo.invalid'").first<number>('n')
    expect(count).toBe(9)
  })

  it('la cuenta demo no se puede borrar y entra al back office solo con DEMO_OPEN', async () => {
    const { token } = await demoSession()
    const del = await call('/me', { method: 'DELETE', token })
    expect(del.status).toBe(403)
    expect(del.data.error).toBe('La cuenta de demostración no se puede borrar')
    expect((await call('/admin/overview', { token, env: OPEN })).status).toBe(200)
    expect((await call('/admin/overview', { token })).status).toBe(403)
  })
})
