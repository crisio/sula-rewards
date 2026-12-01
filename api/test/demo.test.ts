import { describe, expect, it } from 'vitest'
import { call, login } from './helpers'

describe('datos de ejemplo (POST /demo/seed)', () => {
  it('no existe en Sula Rewards (sin DEMO_SEED)', async () => {
    const token = await login('demo-no@test.hn')
    expect((await call('/demo/seed', { method: 'POST', token })).status).toBe(404)
  })

  it('crea tres comercios con programas, clientes, promociones y una tarjeta del usuario', async () => {
    const token = await login('demo-si@test.hn')
    const env = { DEMO_SEED: 'true' }
    const seeded = await call('/demo/seed', { method: 'POST', token, env })
    expect(seeded.status).toBe(201)
    expect(seeded.data.businesses.map((b: { name: string }) => b.name)).toEqual(['Café La Ceiba', 'Restaurante El Fogón', 'Farmacia La Esperanza'])

    const businesses = await call('/businesses', { token })
    expect(businesses.data).toHaveLength(3)
    const fogon = businesses.data.find((b: { name: string }) => b.name === 'Restaurante El Fogón')
    const programs = await call(`/businesses/${fogon.id}/programs`, { token })
    expect(programs.data.map((p: { type: string }) => p.type).sort()).toEqual(['giftcard', 'puntos'])
    const puntos = programs.data.find((p: { type: string }) => p.type === 'puntos')
    expect(puntos.cards).toBe(8)

    // El historial cuadra con el saldo de cada tarjeta.
    const list = await call(`/programs/${puntos.id}/cards`, { token })
    const card = await call(`/cards/${list.data[0].id}`, { token })
    const sum = card.data.movements.reduce((acc: number, m: { points: number }) => acc + m.points, 0)
    expect(sum).toBe(card.data.points)

    const wallet = await call('/wallet', { token })
    expect(wallet.data).toHaveLength(1)
    expect(wallet.data[0].business.name).toBe('Café La Ceiba')

    const feed = await call('/public/promotions')
    expect(feed.data.some((p: { title: string }) => p.title === '2×1 en lattes los martes')).toBe(true)

    // Una segunda vez cabe (3 + 3 > 5 no): se niega con un mensaje claro.
    const again = await call('/demo/seed', { method: 'POST', token, env })
    expect(again.status).toBe(409)
  })
})
