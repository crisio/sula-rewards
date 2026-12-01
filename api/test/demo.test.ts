import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { call, login } from './helpers'

describe('datos de ejemplo (POST /demo/seed)', () => {
  it('no existe en Sula Rewards (sin DEMO_SEED)', async () => {
    const token = await login('demo-no@test.hn')
    expect((await call('/demo/seed', { method: 'POST', token })).status).toBe(404)
  })

  it('crea tres comercios con programas, clientes, juegos, promociones y una tarjeta del usuario', async () => {
    const token = await login('demo-si@test.hn')
    const env_ = { DEMO_SEED: 'true' }
    const seeded = await call('/demo/seed', { method: 'POST', token, env: env_ })
    expect(seeded.status).toBe(201)
    expect(seeded.data.businesses.map((b: { name: string }) => b.name)).toEqual(['Café La Ceiba', 'Restaurante El Fogón', 'Farmacia La Esperanza'])

    const businesses = await call('/businesses', { token })
    expect(businesses.data).toHaveLength(3)
    const fogon = businesses.data.find((b: { name: string }) => b.name === 'Restaurante El Fogón')
    const programs = await call(`/businesses/${fogon.id}/programs`, { token })
    expect(programs.data.map((p: { type: string }) => p.type).sort()).toEqual(['giftcard', 'puntos'])
    const puntos = programs.data.find((p: { type: string }) => p.type === 'puntos')
    expect(puntos.cards).toBeGreaterThanOrEqual(20)
    expect(puntos.cards).toBeLessThanOrEqual(30)

    // El historial cuadra con lo que lleva cada tarjeta.
    const off = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM cards k WHERE k.program_id = ?
         AND (k.points != (SELECT SUM(points) FROM movements WHERE card_id = k.id) OR k.balance_cents != (SELECT SUM(cents) FROM movements WHERE card_id = k.id))`,
    )
      .bind(puntos.id)
      .first<number>('n')
    expect(off).toBe(0)

    // Cada comercio trae su ruleta (con jugadas pasadas); Café La Ceiba, además, la rifa.
    for (const b of businesses.data) {
      const games = (await call(`/businesses/${b.id}/games`, { token })).data
      expect(games.map((g: { type: string }) => g.type)).toEqual(b.name === 'Café La Ceiba' ? ['ruleta', 'rifa'] : ['ruleta'])
    }

    const wallet = await call('/wallet', { token })
    expect(wallet.data).toHaveLength(1)
    expect(wallet.data[0].business.name).toBe('Café La Ceiba')

    const feed = await call('/public/promotions')
    expect(feed.data.some((p: { title: string }) => p.title === '2×1 en lattes los martes')).toBe(true)

    // Una segunda vez no cabe (3 + 3 > 5): se niega con un mensaje claro.
    const again = await call('/demo/seed', { method: 'POST', token, env: env_ })
    expect(again.status).toBe(409)

    // Otra persona también puede cargarla: sus enlaces llevan un número. Su nombre (con comilla) va en su tarjeta.
    const other = await login('demo-otra@test.hn')
    await call('/me', { method: 'PATCH', token: other, json: { full_name: "Ana O'Hara" } })
    const second = await call('/demo/seed', { method: 'POST', token: other, env: env_ })
    expect(second.status).toBe(201)
    expect(second.data.businesses[0].slug).toMatch(/^cafe-la-ceiba-\d{3}$/)
    expect((await call('/wallet', { token: other })).data[0].customer_name).toBe("Ana O'Hara")
  })
})
