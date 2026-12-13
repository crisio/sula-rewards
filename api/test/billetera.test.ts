import { env } from 'cloudflare:test'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cardTopupNote, levelFor, payCode, readPayCode, walletPoints } from '../src/billetera'
import { act, call, login, newCard, nextPhone, setupProgram } from './helpers'

// Billetera de ClinPays (src/billetera.ts): un solo saldo para la red («red», sin WALLET_SCOPE) y recarga de prueba.
// Las vars de arriba de wrangler.jsonc son las de Sula Rewards («negocio»; ver billetera-negocio.test.ts), así que
// aquí van las de env.clinpays.
const ON = { WALLET_ENABLED: 'true', WALLET_SCOPE: undefined, WALLET_DEMO_TOPUP: 'true' }
const OFF = { WALLET_ENABLED: undefined }
const DEMO = { DEMO_OPEN: 'true', ...ON }

const SELLOS = { type: 'sellos', name: 'Tarjeta de café', stamps_goal: 8, reward: 'Café gratis' }
const PUNTOS = { type: 'puntos', name: 'Puntos de la casa', points_per_100: 10, reward_points: 500, reward: 'Almuerzo gratis' }
const CASHBACK = { type: 'cashback', name: 'Cashback de la casa', cashback_bp: 500 }

const NOT_A_WALLET = 'Ese código no es de una billetera'
const EXPIRED = 'Ese código ya venció: pídele que lo abra de nuevo'

/** Un cliente con sesión, con nombre y celular (o sin ellos). */
async function customer(email: string, fullName: string | null = 'Andrea Pérez', phone: string | null = nextPhone()) {
  const token = await login(email)
  const patch = await call('/me', { method: 'PATCH', token, json: { full_name: fullName ?? undefined, phone } })
  expect(patch.status).toBe(200)
  return { token, id: patch.data.id as string, phone: patch.data.phone as string | null, name: fullName }
}

const wallet = (token: string) => call('/me/wallet', { token, env: ON })
const topup = (token: string, amount_cents: unknown, method: unknown = 'demo') => call('/me/wallet/topup', { method: 'POST', token, json: { amount_cents, method }, env: ON })
const movements = (token: string, type?: string) => call(`/me/wallet/movements${type ? `?type=${type}` : ''}`, { token, env: ON })
const transfer = (token: string, phone: unknown, amount_cents: unknown) => call('/me/wallet/transfer', { method: 'POST', token, json: { phone, amount_cents }, env: ON })
const lookup = (token: string, businessId: string, code: unknown) => call(`/businesses/${businessId}/wallet/lookup`, { method: 'POST', token, json: { code }, env: ON })
const charge = (token: string, businessId: string, code: unknown, amount_cents: unknown) =>
  call(`/businesses/${businessId}/wallet/charge`, { method: 'POST', token, json: { code, amount_cents }, env: ON })

async function codeOf(token: string) {
  const res = await call('/me/wallet/pay-code', { method: 'POST', token, env: ON })
  expect(res.status).toBe(200)
  return res.data.code as string
}

/** La firma del código según el contrato, calculada aparte: HMAC-SHA256 en base64url, 22 caracteres. */
async function sign(payload: string) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(env.AUTH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(payload)))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 22)
}

afterEach(() => {
  vi.useRealTimers()
})

describe('billetera: bandera', () => {
  it('sin WALLET_ENABLED las rutas nuevas responden 404', async () => {
    const { token, business } = await setupProgram('sin-billetera@test.hn', SELLOS)
    expect((await call('/me/wallet', { token, env: OFF })).status).toBe(404)
    expect((await call('/me/wallet/movements', { token, env: OFF })).status).toBe(404)
    expect((await call('/me/wallet/topup', { method: 'POST', token, env: OFF, json: { amount_cents: 50_000, method: 'demo' } })).status).toBe(404)
    expect((await call('/me/wallet/pay-code', { method: 'POST', token, env: OFF })).status).toBe(404)
    expect((await call('/me/wallet/transfer', { method: 'POST', token, env: OFF, json: { phone: '99990001', amount_cents: 100 } })).status).toBe(404)
    expect((await call(`/businesses/${business.id}/wallet/lookup`, { method: 'POST', token, env: OFF, json: { code: 'x' } })).status).toBe(404)
    expect((await call(`/businesses/${business.id}/wallet/charge`, { method: 'POST', token, env: OFF, json: { code: 'x', amount_cents: 100 } })).status).toBe(404)
    expect((await call(`/businesses/${business.id}/wallet/topup`, { method: 'POST', token, env: OFF, json: { code: 'x', amount_cents: 10_000 } })).status).toBe(404)
    // La demo del cliente tampoco, aunque la demo esté abierta.
    expect((await call('/demo/customer-session', { method: 'POST', env: { DEMO_OPEN: 'true', ...OFF } })).status).toBe(404)
    // Lo demás sigue igual.
    expect((await call('/me', { token })).status).toBe(200)
    expect((await call(`/businesses/${business.id}/programs`, { token })).status).toBe(200)
  })

  it('sin sesión pide entrar', async () => {
    expect((await call('/me/wallet', { env: ON })).status).toBe(401)
  })
})

describe('billetera: saldo, puntos y niveles', () => {
  it('GET /me/wallet crea la billetera vacía en Bronce', async () => {
    const { token, phone } = await customer('vacia@test.hn')
    const res = await wallet(token)
    expect(res.status).toBe(200)
    expect(res.data).toEqual({
      balance_cents: 0,
      points: 0,
      lifetime_points: 0,
      level: { name: 'Bronce', min: 0, next: { name: 'Plata', min: 2000 }, progress: 0 },
      phone,
      scope: 'red',
      topup: 'demo',
      transfer: true,
      balances: [],
    })
    // Pedirla otra vez no la duplica.
    expect((await wallet(token)).data.balance_cents).toBe(0)
  })

  it('1 punto por cada L 10 y los niveles por puntos ganados en total', () => {
    expect(walletPoints(999)).toBe(0)
    expect(walletPoints(1000)).toBe(1)
    expect(walletPoints(50_000)).toBe(50)
    expect(walletPoints(182_450)).toBe(182)
    expect(levelFor(0)).toEqual({ name: 'Bronce', min: 0, next: { name: 'Plata', min: 2000 }, progress: 0 })
    expect(levelFor(1240)).toEqual({ name: 'Bronce', min: 0, next: { name: 'Plata', min: 2000 }, progress: 0.62 })
    expect(levelFor(1999).progress).toBe(0.999)
    expect(levelFor(2000)).toEqual({ name: 'Plata', min: 2000, next: { name: 'Oro', min: 6000 }, progress: 0 })
    expect(levelFor(4000).progress).toBe(0.5)
    // 5,999 de 6,000 no llena la barra.
    expect(levelFor(5999)).toMatchObject({ name: 'Plata', progress: 0.999 })
    expect(levelFor(6000)).toEqual({ name: 'Oro', min: 6000, next: { name: 'Platino', min: 15000 }, progress: 0 })
    expect(levelFor(10_500).progress).toBe(0.5)
    expect(levelFor(15_000)).toEqual({ name: 'Platino', min: 15000, next: null, progress: 1 })
    expect(levelFor(80_000)).toEqual({ name: 'Platino', min: 15000, next: null, progress: 1 })
  })

  it('recarga de prueba: de L 200 a L 2,000, saldo máximo L 20,000, solo con el método demo', async () => {
    const { token } = await customer('recarga@test.hn')
    const ok = await topup(token, 50_000)
    expect(ok.status).toBe(200)
    expect(ok.data).toMatchObject({
      balance_cents: 50_000,
      points: 50,
      points_earned: 50,
      movement: { kind: 'recarga', cents: 50_000, points: 50, business: null, counterpart: null, note: 'Pago de prueba (demo)' },
    })
    expect(ok.data.movement.id).toBeTruthy()
    expect(Date.parse(ok.data.movement.created_at)).toBeGreaterThan(Date.now() - 60_000)

    // Fuera de rango
    for (const bad of [19_999, 200_001, 0, -50_000, 20_000.5, 'mucho', null]) {
      const res = await topup(token, bad)
      expect(res.status).toBe(400)
      expect(res.data.error).toBe('La recarga es de L 200.00 a L 2,000.00')
    }
    // Solo el pago de prueba o el checkout de tarjeta de prueba (sin card, no).
    for (const method of ['efectivo', null, '']) {
      const res = await topup(token, 50_000, method)
      expect(res.status).toBe(400)
      expect(res.data.error).toBe('Por ahora solo se puede recargar con el pago de prueba')
    }
    expect((await call('/me/wallet/topup', { method: 'POST', token, json: { amount_cents: 50_000 }, env: ON })).status).toBe(400)
    expect((await wallet(token)).data.balance_cents).toBe(50_000)

    // Checkout de tarjeta de prueba: solo la marca y los últimos 4 dígitos; el número completo o el CVV se rechazan.
    const card = (c: unknown) =>
      call('/me/wallet/topup', { method: 'POST', token, json: { amount_cents: 20_000, method: 'tarjeta', card: c }, env: ON })
    const paid = await card({ brand: 'visa', last4: '4242' })
    expect(paid.status).toBe(200)
    expect(paid.data.movement.note).toBe('Visa terminada en 4242 (prueba)')
    for (const bad of [
      { brand: 'visa', last4: '4242', number: '4242424242424242' },
      { brand: 'visa', last4: '4242', cvv: '123' },
      { brand: 'visa', last4: '4242424242424242' },
      { brand: 'diners', last4: '4242' },
      { brand: 'visa' },
      null,
    ]) expect((await card(bad)).status).toBe(400)
    expect((await wallet(token)).data.balance_cents).toBe(70_000)

    // Hasta L 20,000: 9 recargas de L 2,000 llegan a L 18,700; otra de L 2,000 se pasa.
    for (let i = 0; i < 9; i++) expect((await topup(token, 200_000)).status).toBe(200)
    const over = await topup(token, 200_000)
    expect(over.status).toBe(409)
    expect(over.data.error).toBe('Tu saldo no puede pasar de L 20,000.00')
    expect((await wallet(token)).data.balance_cents).toBe(1_870_000)
    // Justo al máximo sí entra.
    const exact = await topup(token, 130_000)
    expect(exact.data).toMatchObject({ balance_cents: 2_000_000, points_earned: 130 })

    // 50 + 20 + 9 × 200 + 130 = 2,000 puntos: Plata.
    const w = (await wallet(token)).data
    expect(w).toMatchObject({ balance_cents: 2_000_000, points: 2000, lifetime_points: 2000 })
    expect(w.level).toEqual({ name: 'Plata', min: 2000, next: { name: 'Oro', min: 6000 }, progress: 0 })
    // La recarga que no entró no dejó movimiento.
    expect((await movements(token)).data).toHaveLength(12)
  })
})

describe('billetera: estado de cuenta', () => {
  it('lempiras: los que mueven saldo; puntos: los que mueven puntos; el más nuevo primero', async () => {
    const a = await customer('estado-a@test.hn', 'Ana Turcios')
    const b = await customer('estado-b@test.hn', 'Bruno Cálix')
    await topup(a.token, 30_000)
    await topup(a.token, 25_050)
    expect((await transfer(a.token, b.phone, 10_000)).status).toBe(200)

    const all = (await movements(a.token)).data
    expect(all.map((m: { kind: string }) => m.kind)).toEqual(['envio', 'recarga', 'recarga'])
    expect(all[0]).toEqual({ id: expect.any(String), kind: 'envio', cents: -10_000, points: 0, business: null, counterpart: 'Bruno Cálix', note: null, created_at: expect.any(String) })
    expect(all[1]).toMatchObject({ kind: 'recarga', cents: 25_050, points: 25 })

    const lempiras = (await movements(a.token, 'lempiras')).data
    expect(lempiras.map((m: { kind: string }) => m.kind)).toEqual(['envio', 'recarga', 'recarga'])
    const puntos = (await movements(a.token, 'puntos')).data
    expect(puntos.map((m: { points: number }) => m.points)).toEqual([25, 30])

    expect((await movements(a.token, 'otro')).status).toBe(400)
    // Cada quien ve lo suyo.
    expect((await movements(b.token)).data.map((m: { kind: string; counterpart: string }) => [m.kind, m.counterpart])).toEqual([['recibido', 'Ana Turcios']])
    expect((await movements(b.token, 'puntos')).data).toEqual([])
  })
})

describe('billetera: código de pago (QR)', () => {
  it('CPW1.<user_id>.<exp_ms>.<firma>: firmado con AUTH_SECRET y vale 30 s', async () => {
    const { token, id } = await customer('qr@test.hn')
    const before = Date.now()
    const res = await call('/me/wallet/pay-code', { method: 'POST', token, env: ON })
    expect(res.status).toBe(200)
    const [prefix, userId, exp, signature, ...rest] = res.data.code.split('.')
    expect(rest).toEqual([])
    expect(prefix).toBe('CPW1')
    expect(userId).toBe(id)
    expect(Number(exp)).toBeGreaterThanOrEqual(before + 30_000)
    expect(Number(exp)).toBeLessThanOrEqual(Date.now() + 30_000)
    expect(signature).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(signature).toBe(await sign(`CPW1.${userId}.${exp}`))
    expect(res.data.expires_at).toBe(new Date(Number(exp)).toISOString())
    // Cada vez sale uno nuevo.
    await new Promise((r) => setTimeout(r, 5))
    expect(await codeOf(token)).not.toBe(res.data.code)
  })

  it('se revisa sin base de datos: vigente hasta los 30 s, después vence', async () => {
    const secret = env.AUTH_SECRET
    const now = Date.parse('2026-12-03T15:00:00.000Z')
    const { code, expires_at } = await payCode(secret, 'usuario-1', now)
    expect(expires_at).toBe('2026-12-03T15:00:30.000Z')
    expect(await readPayCode(secret, code, now)).toBe('usuario-1')
    expect(await readPayCode(secret, ` ${code}\n`, now + 30_000)).toBe('usuario-1')
    await expect(readPayCode(secret, code, now + 30_001)).rejects.toMatchObject({ status: 400, message: EXPIRED })
    // Con otra llave no vale.
    await expect(readPayCode('otra-llave-de-al-menos-32-caracteres!!', code, now)).rejects.toMatchObject({ status: 400, message: NOT_A_WALLET })
  })

  it('en caja: lo que se escanea a los 31 s ya venció', async () => {
    const owner = await setupProgram('caja-reloj@test.hn', SELLOS)
    const { token } = await customer('reloj@test.hn')
    const code = await codeOf(token)
    expect((await lookup(owner.token, owner.business.id, code)).status).toBe(200)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 31_000)
    const late = await lookup(owner.token, owner.business.id, code)
    expect(late.status).toBe(400)
    expect(late.data.error).toBe(EXPIRED)
  })
})

describe('billetera: caja', () => {
  it('lookup: nombre, saldo y nivel; errores de código vencido, inválido o con otra firma', async () => {
    const owner = await setupProgram('caja-lookup@test.hn', SELLOS)
    const a = await customer('lookup-a@test.hn', 'Carla Banegas')
    const b = await customer('lookup-b@test.hn', 'Diego Funes')
    await topup(a.token, 120_000)
    const code = await codeOf(a.token)

    const ok = await lookup(owner.token, owner.business.id, code)
    expect(ok.status).toBe(200)
    expect(ok.data).toEqual({ customer: { name: 'Carla Banegas' }, balance_cents: 120_000, level: { name: 'Bronce' }, scope: 'red' })

    // Vencido (firmado bien, pero hace 31 s)
    const old = await payCode(env.AUTH_SECRET, a.id, Date.now() - 31_000)
    const expired = await lookup(owner.token, owner.business.id, old.code)
    expect(expired.status).toBe(400)
    expect(expired.data.error).toBe(EXPIRED)

    // No es de una billetera: el código de una tarjeta, basura, nada
    for (const bad of ['K7M2-Q9XD-3F8A', 'CPW1.abc', 'CPW2.x.1.y', '', null, 12345]) {
      const res = await lookup(owner.token, owner.business.id, bad)
      expect(res.status).toBe(400)
      expect(res.data.error).toBe(NOT_A_WALLET)
    }
    // La firma de otro: cambiar la persona o el vencimiento no sirve.
    const [, , exp, signature] = code.split('.')
    for (const forged of [`CPW1.${b.id}.${exp}.${signature}`, `CPW1.${a.id}.${Number(exp) + 60_000}.${signature}`, `${code.slice(0, -1)}${code.endsWith('A') ? 'B' : 'A'}`]) {
      const res = await lookup(owner.token, owner.business.id, forged)
      expect(res.status).toBe(400)
      expect(res.data.error).toBe(NOT_A_WALLET)
    }

    // Solo en mis negocios.
    const other = await setupProgram('caja-ajena@test.hn', SELLOS)
    expect((await lookup(other.token, owner.business.id, code)).status).toBe(404)
  })

  it('charge con sellos: saldo insuficiente 409; cobra, da puntos, crea la tarjeta y suma un sello', async () => {
    const owner = await setupProgram('caja-sellos@test.hn', SELLOS)
    const cliente = await customer('cobro-sellos@test.hn', 'Elena Rivera')
    await topup(cliente.token, 50_000)

    const short = await charge(owner.token, owner.business.id, await codeOf(cliente.token), 60_000)
    expect(short.status).toBe(409)
    expect(short.data.error).toBe('Saldo insuficiente: tiene L 500.00')
    expect((await wallet(cliente.token)).data.balance_cents).toBe(50_000)
    expect((await movements(cliente.token)).data).toHaveLength(1)
    // Todavía no tiene tarjeta en el negocio.
    expect((await call('/wallet', { token: cliente.token })).data).toEqual([])

    const bad = await charge(owner.token, owner.business.id, await codeOf(cliente.token), 0)
    expect(bad.status).toBe(400)

    const res = await charge(owner.token, owner.business.id, await codeOf(cliente.token), 12_050)
    expect(res.status).toBe(200)
    expect(res.data).toMatchObject({
      charged_cents: 12_050,
      balance_cents: 37_950,
      points_earned: 12,
      customer: { name: 'Elena Rivera' },
      loyalty: '+1 sello (1 de 8)',
    })
    // La tarjeta como /cards/:id, nueva, con su nombre y su celular, y ya en su cuenta.
    const card = res.data.card
    expect(card).toMatchObject({ customer_name: 'Elena Rivera', phone: cliente.phone, email: null, stamps: 1, program: { name: 'Tarjeta de café' } })
    expect(card.movements.map((m: { kind: string }) => m.kind)).toEqual(['sello', 'alta'])
    expect((await call(`/cards/${card.id}`, { token: owner.token })).data).toEqual(card)
    const mine = (await call('/wallet', { token: cliente.token })).data
    expect(mine.map((k: { id: string }) => k.id)).toEqual([card.id])

    // El movimiento «pago» con el negocio y el programa.
    const [pago] = (await movements(cliente.token)).data
    expect(pago).toMatchObject({
      kind: 'pago',
      cents: -12_050,
      points: 12,
      business: { name: owner.business.name, slug: owner.business.slug },
      counterpart: null,
      note: 'Tarjeta de café',
    })
    expect((await wallet(cliente.token)).data).toMatchObject({ balance_cents: 37_950, points: 62, lifetime_points: 62 })

    // La siguiente vez usa la misma tarjeta; al completar los 8, gana el premio.
    await act(owner.token, card.id, { action: 'sello', count: 6 })
    const eighth = await charge(owner.token, owner.business.id, await codeOf(cliente.token), 5_000)
    expect(eighth.data.card).toMatchObject({ id: card.id, stamps: 0, rewards: 1 })
    expect(eighth.data.loyalty).toBe('+1 sello (8 de 8): ¡ganó Café gratis!')
    const ninth = await charge(owner.token, owner.business.id, await codeOf(cliente.token), 5_000)
    expect(ninth.data.loyalty).toBe('+1 sello (1 de 8)')
    expect(ninth.data.balance_cents).toBe(27_950)
  })

  it('charge con puntos y con cashback: una compra por el monto cobrado', async () => {
    const puntos = await setupProgram('caja-puntos@test.hn', PUNTOS)
    const cashback = await setupProgram('caja-cashback@test.hn', CASHBACK)
    const cliente = await customer('cobro-compras@test.hn', 'Fernando Zelaya')
    await topup(cliente.token, 200_000)

    const p = await charge(puntos.token, puntos.business.id, await codeOf(cliente.token), 40_000)
    expect(p.status).toBe(200)
    expect(p.data).toMatchObject({ charged_cents: 40_000, balance_cents: 160_000, points_earned: 40, loyalty: '+40 puntos' })
    expect(p.data.card).toMatchObject({ points: 40, customer_name: 'Fernando Zelaya' })
    expect(p.data.card.movements[0]).toMatchObject({ kind: 'compra', points: 40, purchase_cents: 40_000 })

    const k = await charge(cashback.token, cashback.business.id, await codeOf(cliente.token), 30_000)
    expect(k.data).toMatchObject({ balance_cents: 130_000, points_earned: 30, loyalty: '+L 15.00 de cashback' })
    expect(k.data.card).toMatchObject({ balance_cents: 1_500 })
    expect((await call('/wallet', { token: cliente.token })).data).toHaveLength(2)
  })

  it('charge usa la tarjeta que ya tiene: la de su cuenta o la de su celular en ese programa', async () => {
    const owner = await setupProgram('caja-existente@test.hn', SELLOS)
    const unida = await customer('ya-unida@test.hn', 'Gabriela Castro')
    await topup(unida.token, 50_000)
    const joined = await call('/wallet/join', { method: 'POST', token: unida.token, json: { slug: owner.business.slug, program_id: owner.program.id } })
    expect(joined.status).toBe(201)
    const res = await charge(owner.token, owner.business.id, await codeOf(unida.token), 10_000)
    expect(res.data.card).toMatchObject({ id: joined.data.id, stamps: 1 })

    // Dada de alta en caja con su número (no está en su cuenta): el sello va ahí y no se crea otra.
    const enCaja = await customer('en-caja@test.hn', 'Héctor Reyes')
    await topup(enCaja.token, 50_000)
    const cardId = await newCard(owner.token, owner.program.id, { customer_name: 'Héctor', phone: enCaja.phone })
    const res2 = await charge(owner.token, owner.business.id, await codeOf(enCaja.token), 10_000)
    expect(res2.data.card).toMatchObject({ id: cardId, stamps: 1 })
    expect(res2.data.loyalty).toBe('+1 sello (1 de 8)')
  })

  it('charge sin celular o sin programa: solo cobra', async () => {
    const owner = await setupProgram('caja-sin-cel@test.hn', SELLOS)
    const sinCel = await customer('sin-celular@test.hn', 'Isabel Ortiz', null)
    await topup(sinCel.token, 50_000)
    const res = await charge(owner.token, owner.business.id, await codeOf(sinCel.token), 20_000)
    expect(res.status).toBe(200)
    expect(res.data).toEqual({ charged_cents: 20_000, balance_cents: 30_000, points_earned: 20, customer: { name: 'Isabel Ortiz' }, card: null, loyalty: null })
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM cards WHERE program_id = ?').bind(owner.program.id).first<number>('n')
    expect(count).toBe(0)

    // Solo gift card: no hay programa que sumar. El pago no lleva nota.
    const gift = await setupProgram('caja-gift@test.hn', { type: 'giftcard', name: 'Tarjeta de regalo' })
    const cliente = await customer('cobro-gift@test.hn', 'Javier Flores')
    await topup(cliente.token, 50_000)
    const res2 = await charge(gift.token, gift.business.id, await codeOf(cliente.token), 10_000)
    expect(res2.data).toMatchObject({ balance_cents: 40_000, card: null, loyalty: null })
    expect((await movements(cliente.token)).data[0]).toMatchObject({ kind: 'pago', note: null, business: { name: gift.business.name } })
  })
})

describe('billetera: recarga en efectivo en caja (red)', () => {
  const cashTopup = (token: string, businessId: string, code: unknown, amount_cents: unknown) =>
    call(`/businesses/${businessId}/wallet/topup`, { method: 'POST', token, json: { code, amount_cents }, env: ON })

  it('a la billetera de la red: se usa en cualquier negocio; máximo L 20,000', async () => {
    const a = await setupProgram('red-caja-a@test.hn', SELLOS)
    const b = await setupProgram('red-caja-b@test.hn', SELLOS)
    const cliente = await customer('red-recarga@test.hn', 'Óscar Paz')
    const res = await cashTopup(a.token, a.business.id, await codeOf(cliente.token), 50_000)
    expect(res.status).toBe(200)
    expect(res.data).toMatchObject({
      loaded_cents: 50_000,
      balance_cents: 50_000,
      points_earned: 50,
      customer: { name: 'Óscar Paz' },
      movement: { kind: 'recarga', cents: 50_000, points: 50, business: { name: a.business.name }, note: 'Efectivo en caja' },
    })
    expect((await cashTopup(a.token, a.business.id, await codeOf(cliente.token), 999)).data.error).toBe('La recarga es de L 10.00 a L 5,000.00')
    // Se cobra en otro negocio: el saldo es de toda la red.
    const paid = await charge(b.token, b.business.id, await codeOf(cliente.token), 20_000)
    expect(paid.data).toMatchObject({ balance_cents: 30_000 })
    expect((await wallet(cliente.token)).data).toMatchObject({ balance_cents: 30_000, points: 70, balances: [] })

    await topup(cliente.token, 200_000)
    for (let i = 0; i < 3; i++) await cashTopup(a.token, a.business.id, await codeOf(cliente.token), 500_000)
    const over = await cashTopup(a.token, a.business.id, await codeOf(cliente.token), 270_001)
    expect(over.status).toBe(409)
    expect(over.data.error).toBe('Su saldo no puede pasar de L 20,000.00')
    const exact = await cashTopup(a.token, a.business.id, await codeOf(cliente.token), 270_000)
    expect(exact.data.balance_cents).toBe(2_000_000)
  })

  it('sin WALLET_DEMO_TOPUP no hay recarga de prueba', async () => {
    const { token } = await customer('red-sin-demo@test.hn')
    const env = { ...ON, WALLET_DEMO_TOPUP: undefined }
    const res = await call('/me/wallet/topup', { method: 'POST', token, json: { amount_cents: 50_000, method: 'demo' }, env })
    expect(res.status).toBe(403)
    expect(res.data.error).toBe('Aquí la recarga se hace en caja: paga en efectivo y muestra tu QR')
    expect((await call('/me/wallet', { token, env })).data).toMatchObject({ scope: 'red', topup: 'caja', transfer: true })
  })
})

describe('billetera: transferencias', () => {
  it('envía a otro celular con cuenta; 404 sin cuenta, 400 a uno mismo, 409 sin saldo', async () => {
    const a = await customer('envia@test.hn', 'Karla Mejía')
    const b = await customer('recibe@test.hn', 'Luis Aguilar')
    await topup(a.token, 100_000)

    const ok = await transfer(a.token, `+504 ${b.phone!.slice(4, 8)}-${b.phone!.slice(8)}`, 25_000)
    expect(ok.status).toBe(200)
    expect(ok.data).toEqual({ balance_cents: 75_000, to: { name: 'Luis Aguilar' } })
    expect((await wallet(b.token)).data).toMatchObject({ balance_cents: 25_000, points: 0 })
    expect((await wallet(a.token)).data).toMatchObject({ balance_cents: 75_000, points: 100 })
    expect((await movements(a.token)).data[0]).toMatchObject({ kind: 'envio', cents: -25_000, points: 0, counterpart: 'Luis Aguilar' })
    expect((await movements(b.token)).data[0]).toMatchObject({ kind: 'recibido', cents: 25_000, points: 0, counterpart: 'Karla Mejía' })

    const nobody = await transfer(a.token, '99887766', 1_000)
    expect(nobody.status).toBe(404)
    expect(nobody.data.error).toBe('Ese celular no tiene cuenta')

    const self = await transfer(a.token, a.phone, 1_000)
    expect(self.status).toBe(400)

    const short = await transfer(a.token, b.phone, 80_000)
    expect(short.status).toBe(409)
    expect(short.data.error).toBe('Saldo insuficiente: tienes L 750.00')

    expect((await transfer(a.token, '1234', 1_000)).status).toBe(400)
    expect((await transfer(a.token, b.phone, 0)).status).toBe(400)
    // Nada de eso movió saldo.
    expect((await wallet(a.token)).data.balance_cents).toBe(75_000)
    expect((await wallet(b.token)).data.balance_cents).toBe(25_000)
  })
})

describe('billetera: demo del cliente', () => {
  async function customerSession() {
    const res = await call('/demo/customer-session', { method: 'POST', env: DEMO })
    expect(res.status).toBe(200)
    return res.data as { token: string; user: { id: string; email: string; full_name: string; phone: string } }
  }

  it('POST /demo/customer-session: Andrea Paz con la tarjeta de ejemplo y L 350.00', async () => {
    const { token, user } = await customerSession()
    expect(user).toEqual({ id: expect.any(String), email: 'cliente@demo.invalid', full_name: 'Andrea Paz', phone: '+50499990000' })

    // La tarjeta de ejemplo de Café La Ceiba (la de /demo/info) está en su cuenta.
    const info = await call('/demo/info', { env: DEMO })
    const cards = (await call('/wallet', { token })).data as { id: string; business: { name: string }; program: { type: string }; balance_cents: number }[]
    expect(cards.map((k) => k.id)).toContain(info.data.card_id)
    expect(cards.find((k) => k.id === info.data.card_id)!.business.name).toBe('Café La Ceiba')
    // Y su gift card de Restaurante El Fogón con L 500.00, para cargarla con la billetera.
    const gift = cards.find((k) => k.program.type === 'giftcard')!
    expect(gift.business.name).toBe('Restaurante El Fogón')
    expect(gift.balance_cents).toBe(50_000)

    const w = (await call('/me/wallet', { token, env: DEMO })).data
    expect(w).toEqual({
      balance_cents: 35_000,
      points: 1240,
      lifetime_points: 1240,
      level: { name: 'Bronce', min: 0, next: { name: 'Plata', min: 2000 }, progress: 0.62 },
      phone: '+50499990000',
      scope: 'red',
      topup: 'demo',
      transfer: true,
      balances: [],
    })
    // 8 movimientos de las últimas semanas que cuadran con el saldo y los puntos, nunca en negativo ni en el futuro.
    const list = (await call('/me/wallet/movements', { token, env: DEMO })).data as { kind: string; cents: number; points: number; business: { name: string } | null; note: string; created_at: string }[]
    expect(list).toHaveLength(8)
    expect(list.reduce((a, m) => a + m.cents, 0)).toBe(35_000)
    expect(list.reduce((a, m) => a + m.points, 0)).toBe(1240)
    expect(new Set(list.map((m) => m.kind))).toEqual(new Set(['recarga', 'pago']))
    let balance = 0
    for (const m of [...list].reverse()) {
      balance += m.cents
      expect(balance).toBeGreaterThanOrEqual(0)
    }
    expect(list.every((m) => Date.parse(m.created_at) < Date.now())).toBe(true)
    expect(list.every((m, i) => i === 0 || m.created_at <= list[i - 1].created_at)).toBe(true)
    const pagos = list.filter((m) => m.kind === 'pago')
    expect(pagos.map((m) => m.business?.name)).toEqual(['Seguros del Norte', 'Café La Ceiba', 'Boutique Amaranto', 'Súper La Colonia Express'])
    expect(pagos.find((m) => m.business?.name === 'Café La Ceiba')!.note).toBe('Tarjeta de café')

    // No tiene negocios y no se puede borrar.
    expect((await call('/businesses', { token })).data).toEqual([])
    const del = await call('/me', { method: 'DELETE', token })
    expect(del.status).toBe(403)
    expect(del.data.error).toBe('La cuenta de demostración no se puede borrar')

    // Abrirla otra vez no la regresa: lo que hizo se queda hasta reiniciar.
    await call('/me/wallet/topup', { method: 'POST', token, json: { amount_cents: 20_000, method: 'demo' }, env: DEMO })
    const again = await customerSession()
    expect(again.user.id).toBe(user.id)
    expect((await call('/me/wallet', { token: again.token, env: DEMO })).data.balance_cents).toBe(55_000)

    // Carga su gift card con su saldo; entrar otra vez no se la cambia.
    const loaded = await call('/me/wallet/giftcard', { method: 'POST', token, env: DEMO, json: { card_id: gift.id, amount_cents: 10_000 } })
    expect(loaded.data).toMatchObject({ balance_cents: 45_000, card: { balance_cents: 60_000 } })
    await customerSession()
    const reopened = (await call('/wallet', { token })).data as { id: string; balance_cents: number }[]
    expect(reopened.filter((k) => k.id === gift.id).map((k) => k.balance_cents)).toEqual([60_000])
  })

  it('transfiere a Luis Mejía, paga en Café La Ceiba con su tarjeta y /demo/reset la regresa', async () => {
    const { token, user } = await customerSession()
    const luis = await call('/me/wallet/transfer', { method: 'POST', token, json: { phone: '99990001', amount_cents: 5_000 }, env: DEMO })
    expect(luis.status).toBe(200)
    expect(luis.data.to).toEqual({ name: 'Luis Mejía' })

    // En caja de Café La Ceiba (la cuenta del comercio de la demo): el sello va a su tarjeta de ejemplo.
    const demo = (await call('/demo/session', { method: 'POST', env: DEMO })).data
    const cafe = ((await call('/businesses', { token: demo.token })).data as { id: string; name: string }[]).find((b) => b.name === 'Café La Ceiba')!
    const info = (await call('/demo/info', { env: DEMO })).data
    const code = (await call('/me/wallet/pay-code', { method: 'POST', token, env: DEMO })).data.code
    const paid = await call(`/businesses/${cafe.id}/wallet/charge`, { method: 'POST', token: demo.token, json: { code, amount_cents: 9_500 }, env: DEMO })
    expect(paid.status).toBe(200)
    expect(paid.data.card.id).toBe(info.card_id)
    expect(paid.data.customer).toEqual({ name: 'Andrea Paz' })
    expect(paid.data.loyalty).toMatch(/^\+1 sello/)
    await call('/me', { method: 'PATCH', token, json: { full_name: 'Otra persona', phone: null } })

    // Reiniciar (la cuenta del comercio de la demo): billetera, nombre, celular y tarjeta de ejemplo como al principio.
    const reset = await call('/demo/reset', { method: 'POST', token: demo.token, env: DEMO })
    expect(reset.status).toBe(200)
    expect((await call('/me', { token })).data).toEqual({ id: user.id, email: 'cliente@demo.invalid', full_name: 'Andrea Paz', phone: '+50499990000' })
    expect((await call('/me/wallet', { token, env: DEMO })).data).toMatchObject({ balance_cents: 35_000, points: 1240, lifetime_points: 1240 })
    expect((await call('/me/wallet/movements', { token, env: DEMO })).data).toHaveLength(8)
    const newInfo = (await call('/demo/info', { env: DEMO })).data
    expect(newInfo.card_id).not.toBe(info.card_id)
    // De nuevo con su tarjeta de ejemplo (la nueva) y su gift card.
    const after = (await call('/wallet', { token })).data as { id: string; program: { type: string } }[]
    expect(after.map((k) => k.id)).toContain(newInfo.card_id)
    expect(after.map((k) => k.program.type).sort()).toEqual(['giftcard', 'sellos'])
    // Luis vuelve a empezar sin saldo.
    const luisId = await env.DB.prepare("SELECT id FROM users WHERE email = 'cliente2@demo.invalid'").first<string>('id')
    const luisWallet = await env.DB.prepare('SELECT COUNT(*) AS n FROM wallets WHERE user_id = ?').bind(luisId).first<number>('n')
    expect(luisWallet).toBe(0)

    // El cliente de prueba también puede reiniciar la demo; una cuenta cualquiera no.
    expect((await call('/demo/reset', { method: 'POST', token, env: DEMO })).status).toBe(200)
    const other = await login('no-demo-billetera@test.hn')
    expect((await call('/demo/reset', { method: 'POST', token: other, env: DEMO })).status).toBe(403)
  })
})

describe('nota de la recarga con tarjeta', () => {
  it('acepta cualquier otra tarjeta como «Tarjeta» y sigue sin aceptar el número completo', () => {
    expect(cardTopupNote({ brand: 'otra', last4: '1117' })).toBe('Tarjeta terminada en 1117 (prueba)')
    expect(cardTopupNote({ brand: 'amex', last4: '0005' })).toBe('American Express terminada en 0005 (prueba)')
    expect(() => cardTopupNote({ brand: 'otra', last4: '1117', number: '6011111111111117' })).toThrow()
    expect(() => cardTopupNote({ brand: 'diners', last4: '1117' })).toThrow()
  })
})

describe('billetera: cargar una gift card con el saldo', () => {
  const load = (token: string, card_id: unknown, amount_cents: unknown, env: Record<string, unknown> = ON) =>
    call('/me/wallet/giftcard', { method: 'POST', token, json: { card_id, amount_cents }, env })

  /** Una tarjeta del programa, ya en la cuenta del cliente (el negocio la da de alta con su correo). */
  async function myCard(merchant: string, programId: string, email: string, token: string) {
    const id = await newCard(merchant, programId, { email })
    expect((await call('/wallet', { token })).status).toBe(200)
    return id
  }

  it('pasa saldo de la billetera a la gift card, sin puntos, con su movimiento en las dos', async () => {
    const gift = await setupProgram('gc-negocio@test.hn', { type: 'giftcard', name: 'Tarjeta de regalo' })
    const a = await customer('gc-a@test.hn', 'Ana Turcios')
    const cardId = await myCard(gift.token, gift.program.id, 'gc-a@test.hn', a.token)
    await topup(a.token, 50_000)

    const res = await load(a.token, cardId, 12_550)
    expect(res.status).toBe(200)
    expect(res.data).toMatchObject({ balance_cents: 37_450, loaded_cents: 12_550, card: { id: cardId, balance_cents: 12_550, program: { type: 'giftcard' } } })
    expect((await wallet(a.token)).data).toMatchObject({ balance_cents: 37_450, points: 50 })

    const [m] = (await movements(a.token)).data
    expect(m).toMatchObject({ kind: 'giftcard', cents: -12_550, points: 0, business: { name: gift.business.name }, note: 'Tarjeta de regalo' })
    const detail = await call(`/wallet/cards/${cardId}`, { token: a.token })
    expect(detail.data.balance_cents).toBe(12_550)
    expect(detail.data.movements[0]).toMatchObject({ kind: 'recarga', cents: 12_550 })
  })

  it('todo o nada: sin saldo suficiente no cambia nada', async () => {
    const gift = await setupProgram('gc-negocio2@test.hn', { type: 'giftcard', name: 'Tarjeta de regalo' })
    const a = await customer('gc-b@test.hn')
    const cardId = await myCard(gift.token, gift.program.id, 'gc-b@test.hn', a.token)
    await topup(a.token, 20_000)
    const res = await load(a.token, cardId, 20_001)
    expect(res.status).toBe(409)
    expect(res.data.error).toBe('Saldo insuficiente: tienes L 200.00')
    expect((await wallet(a.token)).data.balance_cents).toBe(20_000)
    expect((await call(`/wallet/cards/${cardId}`, { token: a.token })).data.balance_cents).toBe(0)
    expect((await movements(a.token)).data).toHaveLength(1)
  })

  it('solo gift cards suyas, con un monto válido y solo en «red»', async () => {
    const gift = await setupProgram('gc-negocio3@test.hn', { type: 'giftcard', name: 'Tarjeta de regalo' })
    const cafe = await setupProgram('gc-cafe@test.hn', SELLOS)
    const a = await customer('gc-c@test.hn')
    const b = await customer('gc-d@test.hn')
    const mine = await myCard(gift.token, gift.program.id, 'gc-c@test.hn', a.token)
    const sellos = await myCard(cafe.token, cafe.program.id, 'gc-c@test.hn', a.token)
    const ajena = await myCard(gift.token, gift.program.id, 'gc-d@test.hn', b.token)
    await topup(a.token, 50_000)

    expect((await load(a.token, ajena, 1_000)).status).toBe(404)
    expect((await load(a.token, sellos, 1_000)).data.error).toBe('Con tu saldo solo se cargan gift cards')
    expect((await load(a.token, mine, 50)).status).toBe(400)
    expect((await load(a.token, undefined, 1_000)).status).toBe(400)
    expect((await load(a.token, mine, 1_000, { ...ON, WALLET_SCOPE: 'negocio' })).status).toBe(403)
    expect((await load(a.token, mine, 1_000, OFF)).status).toBe(404)
    expect((await wallet(a.token)).data.balance_cents).toBe(50_000)
  })
})
