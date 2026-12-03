import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { call, login, nextPhone, setupProgram } from './helpers'

// Billetera de Sula Rewards (src/billetera.ts) con dinero real: WALLET_SCOPE = "negocio". El saldo es de cada negocio,
// se carga en efectivo en su caja y solo se usa ahí; sin recarga de prueba ni transferencias. Sin `env` en las llamadas:
// son las vars de arriba de wrangler.jsonc, las de Sula Rewards.

const SELLOS = { type: 'sellos', name: 'Tarjeta de café', stamps_goal: 8, reward: 'Café gratis' }

async function customer(email: string, fullName = 'Andrea Pérez') {
  const token = await login(email)
  const patch = await call('/me', { method: 'PATCH', token, json: { full_name: fullName, phone: nextPhone() } })
  expect(patch.status).toBe(200)
  return { token, id: patch.data.id as string, phone: patch.data.phone as string }
}

const wallet = (token: string) => call('/me/wallet', { token })
const movements = (token: string) => call('/me/wallet/movements', { token })
const codeOf = async (token: string) => (await call('/me/wallet/pay-code', { method: 'POST', token })).data.code as string
const lookup = (token: string, businessId: string, code: string) => call(`/businesses/${businessId}/wallet/lookup`, { method: 'POST', token, json: { code } })
const charge = (token: string, businessId: string, code: string, amount_cents: unknown) =>
  call(`/businesses/${businessId}/wallet/charge`, { method: 'POST', token, json: { code, amount_cents } })
const cashTopup = (token: string, businessId: string, code: unknown, amount_cents: unknown) =>
  call(`/businesses/${businessId}/wallet/topup`, { method: 'POST', token, json: { code, amount_cents } })

describe('billetera por negocio (Sula Rewards)', () => {
  it('wrangler.jsonc: Sula con billetera por negocio y sin recarga de prueba', () => {
    expect(env.WALLET_ENABLED).toBe('true')
    expect(env.WALLET_SCOPE).toBe('negocio')
    expect(env.WALLET_DEMO_TOPUP).toBeUndefined()
  })

  it('GET /me/wallet: scope negocio, recarga en caja, sin transferencias y sin saldos todavía', async () => {
    const { token, phone } = await customer('negocio-vacia@test.hn')
    const res = await wallet(token)
    expect(res.status).toBe(200)
    expect(res.data).toEqual({
      balance_cents: 0,
      points: 0,
      lifetime_points: 0,
      level: { name: 'Bronce', min: 0, next: { name: 'Plata', min: 2000 }, progress: 0 },
      phone,
      scope: 'negocio',
      topup: 'caja',
      transfer: false,
      balances: [],
    })
  })

  it('la recarga de prueba y las transferencias responden 403', async () => {
    const a = await customer('negocio-403-a@test.hn')
    const b = await customer('negocio-403-b@test.hn')
    const demo = await call('/me/wallet/topup', { method: 'POST', token: a.token, json: { amount_cents: 50_000, method: 'demo' } })
    expect(demo.status).toBe(403)
    expect(demo.data.error).toBe('Aquí la recarga se hace en caja: paga en efectivo y muestra tu QR')
    const sent = await call('/me/wallet/transfer', { method: 'POST', token: a.token, json: { phone: b.phone, amount_cents: 1_000 } })
    expect(sent.status).toBe(403)
    expect(sent.data.error).toBe('Aquí el saldo es de cada negocio: no se puede enviar')
    expect((await movements(a.token)).data).toEqual([])
  })

  it('recarga en efectivo en caja: de L 10 a L 5,000, con su movimiento y sus puntos', async () => {
    const owner = await setupProgram('negocio-caja@test.hn', SELLOS)
    const cliente = await customer('negocio-recarga@test.hn', 'Marta Lagos')

    for (const bad of [999, 500_001, 0, -1_000, 1_000.5, 'mucho', null]) {
      const res = await cashTopup(owner.token, owner.business.id, await codeOf(cliente.token), bad)
      expect(res.status).toBe(400)
      expect(res.data.error).toBe('La recarga es de L 10.00 a L 5,000.00')
    }
    expect((await cashTopup(owner.token, owner.business.id, 'K7M2-Q9XD-3F8A', 10_000)).data.error).toBe('Ese código no es de una billetera')

    const ok = await cashTopup(owner.token, owner.business.id, await codeOf(cliente.token), 1_000)
    expect(ok.status).toBe(200)
    expect(ok.data).toEqual({
      loaded_cents: 1_000,
      balance_cents: 1_000,
      points_earned: 1,
      customer: { name: 'Marta Lagos' },
      movement: {
        id: expect.any(String),
        kind: 'recarga',
        cents: 1_000,
        points: 1,
        business: { name: owner.business.name, slug: owner.business.slug },
        counterpart: null,
        note: 'Efectivo en caja',
        created_at: expect.any(String),
      },
    })
    const top = await cashTopup(owner.token, owner.business.id, await codeOf(cliente.token), 500_000)
    expect(top.data).toMatchObject({ loaded_cents: 500_000, balance_cents: 501_000, points_earned: 500 })

    // Los puntos y el nivel son de la red; el saldo, de este negocio (wallets.balance_cents no se usa).
    const w = (await wallet(cliente.token)).data
    expect(w).toMatchObject({ balance_cents: 501_000, points: 501, lifetime_points: 501, scope: 'negocio' })
    expect(w.balances).toEqual([{ business: { id: owner.business.id, name: owner.business.name, slug: owner.business.slug, logo_url: null }, balance_cents: 501_000 }])
    const raw = await env.DB.prepare('SELECT balance_cents FROM wallets WHERE user_id = ?').bind(cliente.id).first<number>('balance_cents')
    expect(raw).toBe(0)

    // Solo en mis negocios.
    const ajeno = await setupProgram('negocio-ajeno@test.hn', SELLOS)
    expect((await cashTopup(ajeno.token, owner.business.id, await codeOf(cliente.token), 10_000)).status).toBe(404)
  })

  it('el saldo solo se usa en su negocio: lookup y cobro en otro negocio ven L 0.00', async () => {
    const cafe = await setupProgram('negocio-cafe@test.hn', SELLOS)
    const panaderia = await setupProgram('negocio-panaderia@test.hn', { type: 'puntos', name: 'Puntos del pan', points_per_100: 10, reward_points: 500, reward: 'Pan gratis' })
    const cliente = await customer('negocio-uso@test.hn', 'Nora Bonilla')
    await cashTopup(cafe.token, cafe.business.id, await codeOf(cliente.token), 30_000)

    expect((await lookup(cafe.token, cafe.business.id, await codeOf(cliente.token))).data).toEqual({
      customer: { name: 'Nora Bonilla' },
      balance_cents: 30_000,
      level: { name: 'Bronce' },
      scope: 'negocio',
    })
    expect((await lookup(panaderia.token, panaderia.business.id, await codeOf(cliente.token))).data).toMatchObject({ balance_cents: 0, scope: 'negocio' })

    // Cobrar en otro negocio: no tiene saldo ahí.
    const otro = await charge(panaderia.token, panaderia.business.id, await codeOf(cliente.token), 5_000)
    expect(otro.status).toBe(409)
    expect(otro.data.error).toBe('Saldo insuficiente en este negocio: tiene L 0.00')
    // Más de lo que tiene en su negocio.
    const mucho = await charge(cafe.token, cafe.business.id, await codeOf(cliente.token), 30_001)
    expect(mucho.status).toBe(409)
    expect(mucho.data.error).toBe('Saldo insuficiente en este negocio: tiene L 300.00')
    expect((await movements(cliente.token)).data).toHaveLength(1)
    expect((await wallet(cliente.token)).data).toMatchObject({ balance_cents: 30_000, points: 30 })

    // En su negocio sí: descuenta de ahí, da puntos y suma el sello.
    const ok = await charge(cafe.token, cafe.business.id, await codeOf(cliente.token), 12_000)
    expect(ok.status).toBe(200)
    expect(ok.data).toMatchObject({ charged_cents: 12_000, balance_cents: 18_000, points_earned: 12, customer: { name: 'Nora Bonilla' }, loyalty: '+1 sello (1 de 8)' })
    expect((await movements(cliente.token)).data[0]).toMatchObject({ kind: 'pago', cents: -12_000, points: 12, business: { name: cafe.business.name } })

    // Con saldo en los dos: el total es la suma y el de más saldo va primero.
    await cashTopup(panaderia.token, panaderia.business.id, await codeOf(cliente.token), 25_000)
    const w = (await wallet(cliente.token)).data
    expect(w).toMatchObject({ balance_cents: 43_000, points: 67, lifetime_points: 67 })
    expect(w.balances.map((b: { business: { id: string }; balance_cents: number }) => [b.business.id, b.balance_cents])).toEqual([
      [panaderia.business.id, 25_000],
      [cafe.business.id, 18_000],
    ])
    // Gastado todo en un negocio, sigue en la lista (tuvo saldo) con L 0.00, al final.
    await charge(cafe.token, cafe.business.id, await codeOf(cliente.token), 18_000)
    const after = (await wallet(cliente.token)).data
    expect(after.balance_cents).toBe(25_000)
    expect(after.balances.map((b: { balance_cents: number }) => b.balance_cents)).toEqual([25_000, 0])
  })

  it('saldo máximo de L 20,000 en cada negocio, todo o nada', async () => {
    const a = await setupProgram('negocio-max-a@test.hn', SELLOS)
    const b = await setupProgram('negocio-max-b@test.hn', SELLOS)
    const cliente = await customer('negocio-max@test.hn')
    for (let i = 0; i < 4; i++) expect((await cashTopup(a.token, a.business.id, await codeOf(cliente.token), 500_000)).status).toBe(200)
    const over = await cashTopup(a.token, a.business.id, await codeOf(cliente.token), 1_000)
    expect(over.status).toBe(409)
    expect(over.data.error).toBe('Su saldo no puede pasar de L 20,000.00')
    // No dejó movimiento ni puntos.
    expect((await movements(cliente.token)).data).toHaveLength(4)
    expect((await wallet(cliente.token)).data).toMatchObject({ balance_cents: 2_000_000, points: 2_000 })
    // En otro negocio sí entra: el máximo es por negocio.
    const otro = await cashTopup(b.token, b.business.id, await codeOf(cliente.token), 1_000)
    expect(otro.data).toMatchObject({ balance_cents: 1_000 })
    expect((await wallet(cliente.token)).data.balance_cents).toBe(2_001_000)
  })
})
