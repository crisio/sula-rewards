import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { act, call, login, newCard, setupProgram } from './helpers'
import { couponCode, pickWeighted } from '../src/games'

const SELLOS = { type: 'sellos', name: 'Café', stamps_goal: 8, reward: 'Café gratis' }

async function ruleta(token: string, businessId: string, prizes: Record<string, unknown>[] = [{ label: 'Café gratis', weight: 1 }, { label: 'Postre', weight: 1 }]) {
  const res = await call(`/businesses/${businessId}/games`, { method: 'POST', token, json: { type: 'ruleta', name: 'Ruleta de la suerte', prizes } })
  expect(res.status).toBe(201)
  return res.data
}

const publicGames = async (cardId: string) => (await call(`/public/cards/${cardId}/games`)).data
const spin = (cardId: string, gameId: string) => call(`/public/cards/${cardId}/games/${gameId}/spin`, { method: 'POST' })

/** Mueve los movimientos de una tarjeta al pasado (antes de que existiera el juego). */
const backdate = (cardId: string) =>
  env.DB.prepare('UPDATE movements SET created_at = ? WHERE card_id = ?').bind(new Date(Date.now() - 3 * 24 * 3600_000).toISOString(), cardId).run()

describe('azar', () => {
  it('pickWeighted respeta el peso de cada premio', () => {
    let hits = 0
    const n = 8000
    for (let i = 0; i < n; i++) hits += pickWeighted([1, 3])
    expect(hits / n).toBeGreaterThan(0.72)
    expect(hits / n).toBeLessThan(0.78)
    for (let i = 0; i < 200; i++) expect(pickWeighted([0, 5, 0])).toBe(1)
  })

  it('el cupón tiene 6 caracteres que se dictan sin confusiones', () => {
    for (let i = 0; i < 50; i++) expect(couponCode()).toMatch(/^[2-9A-HJKMNP-TV-Z]{6}$/)
  })
})

describe('ruleta', () => {
  it('se crea con 2 a 10 premios; la rifa pide su premio', async () => {
    const { token, business } = await setupProgram('juegos-crear@test.hn', SELLOS)
    const path = `/businesses/${business.id}/games`
    const bad = async (json: unknown) => (await call(path, { method: 'POST', token, json })).status
    expect(await bad({ type: 'ruleta', name: 'Ruleta', prizes: [{ label: 'Uno', weight: 1 }] })).toBe(400)
    expect(await bad({ type: 'ruleta', name: 'Ruleta', prizes: Array.from({ length: 11 }, (_, i) => ({ label: `P${i}`, weight: 1 })) })).toBe(400)
    expect(await bad({ type: 'ruleta', name: 'Ruleta', prizes: [{ label: 'Nada', weight: 1, losing: true }, { label: 'Nada', weight: 1, losing: true }] })).toBe(400)
    expect(await bad({ type: 'rifa', name: 'Rifa' })).toBe(400)
    expect(await bad({ type: 'bingo', name: 'Bingo' })).toBe(400)

    const created = await ruleta(token, business.id, [
      { label: 'Café gratis', weight: 3, color: '#F48020' },
      { label: 'Sigue intentando', weight: 5, losing: true },
    ])
    expect(created).toMatchObject({ type: 'ruleta', name: 'Ruleta de la suerte', active: true, winner: null, prize: null, draw_on: null })
    expect(created.prizes).toEqual([
      { id: expect.any(String), label: 'Café gratis', weight: 3, color: '#f48020', losing: false, position: 0 },
      { id: expect.any(String), label: 'Sigue intentando', weight: 5, color: expect.stringMatching(/^#[0-9a-f]{6}$/), losing: true, position: 1 },
    ])
    expect(created.stats).toEqual({ plays: 0, prizes_given: 0, redeemed: 0, tickets: 0, participants: 0 })

    const rifa = await call(path, { method: 'POST', token, json: { type: 'rifa', name: 'Rifa navideña', prize: 'Canasta navideña', draw_on: '2099-12-20' } })
    expect(rifa.status).toBe(201)
    expect(rifa.data).toMatchObject({ type: 'rifa', prize: 'Canasta navideña', draw_on: '2099-12-20', prizes: [], winner: null, drawn_at: null })
    const list = await call(path, { token })
    expect(list.data.map((g: { type: string }) => g.type)).toEqual(['ruleta', 'rifa'])
  })

  it('otro dueño no ve, no cambia ni borra los juegos ajenos', async () => {
    const { token, business } = await setupProgram('juegos-dueno@test.hn', SELLOS)
    const game = await ruleta(token, business.id)
    const intruder = await login('juegos-intruso@test.hn')
    expect((await call(`/businesses/${business.id}/games`, { token: intruder })).status).toBe(404)
    expect((await call(`/businesses/${business.id}/games`, { method: 'POST', token: intruder, json: { type: 'rifa', name: 'Rifa', prize: 'Algo' } })).status).toBe(404)
    expect((await call(`/games/${game.id}`, { method: 'PATCH', token: intruder, json: { active: false } })).status).toBe(404)
    expect((await call(`/games/${game.id}`, { method: 'DELETE', token: intruder })).status).toBe(404)
    expect((await call(`/games/${game.id}/draw`, { method: 'POST', token: intruder })).status).toBe(404)
    expect((await call(`/businesses/${business.id}/games`)).status).toBe(401)
  })

  it('las vueltas salen de las visitas desde que existe el juego, y se gira hasta 409', async () => {
    const { token, business, program } = await setupProgram('juegos-vueltas@test.hn', SELLOS)
    const card = await newCard(token, program.id)
    await act(token, card, { action: 'sello' })
    await backdate(card) // esa visita fue antes de la ruleta: no cuenta
    const game = await ruleta(token, business.id, [
      { label: 'Café gratis', weight: 1 },
      { label: 'Sigue intentando', weight: 1, losing: true },
      { label: 'Postre gratis', weight: 1 },
    ])

    let [g] = await publicGames(card)
    expect(g).toMatchObject({ id: game.id, type: 'ruleta', name: 'Ruleta de la suerte', spins: 0, tickets: 0, winner: null })
    expect(g.prizes.map((p: { label: string }) => p.label)).toEqual(['Café gratis', 'Sigue intentando', 'Postre gratis'])
    expect(g.prizes[0]).toEqual({ id: expect.any(String), label: 'Café gratis', color: expect.any(String), losing: false })
    const none = await spin(card, game.id)
    expect(none.status).toBe(409)
    expect(none.data.error).toBe('No tienes vueltas')

    await act(token, card, { action: 'sello' })
    await act(token, card, { action: 'sello', count: 1 })
    ;[g] = await publicGames(card)
    expect(g.spins).toBe(2)

    const first = await spin(card, game.id)
    expect(first.status).toBe(200)
    expect(first.data.spins).toBe(1)
    expect(g.prizes[first.data.index]).toEqual(first.data.prize)
    if (first.data.prize.losing) expect(first.data.code).toBeNull()
    else expect(first.data.code).toMatch(/^[2-9A-Z]{6}$/)
    expect((await spin(card, game.id)).data.spins).toBe(0)
    expect((await spin(card, game.id)).status).toBe(409)

    // Una compra o un sello más, una vuelta más.
    await act(token, card, { action: 'sello' })
    expect((await publicGames(card))[0].spins).toBe(1)

    const [listed] = (await call(`/businesses/${business.id}/games`, { token })).data
    expect(listed.stats).toMatchObject({ plays: 2, tickets: 3, participants: 1 })
  })

  it('solo cuentan las tarjetas del mismo negocio; pausado o borrado ya no se juega', async () => {
    const a = await setupProgram('juegos-a@test.hn', SELLOS)
    const b = await setupProgram('juegos-b@test.hn', SELLOS)
    const game = await ruleta(a.token, a.business.id)
    const otherCard = await newCard(b.token, b.program.id)
    await act(b.token, otherCard, { action: 'sello' })
    expect(await publicGames(otherCard)).toEqual([])
    expect((await spin(otherCard, game.id)).status).toBe(404)

    // Un segundo programa del mismo negocio sí cuenta.
    const puntos = await call(`/businesses/${a.business.id}/programs`, {
      method: 'POST',
      token: a.token,
      json: { type: 'puntos', name: 'Puntos', points_per_100: 10, reward_points: 100, reward: 'Postre' },
    })
    const card = await newCard(a.token, puntos.data.id)
    await act(a.token, card, { action: 'compra', amount_cents: 15_000 })
    expect((await publicGames(card))[0].spins).toBe(1)

    const paused = await call(`/games/${game.id}`, { method: 'PATCH', token: a.token, json: { active: false, name: 'Ruleta pausada' } })
    expect(paused.status).toBe(200)
    expect(paused.data).toMatchObject({ name: 'Ruleta pausada', active: false })
    expect(await publicGames(card)).toEqual([])
    expect((await spin(card, game.id)).status).toBe(404)

    expect((await call(`/games/${game.id}`, { method: 'DELETE', token: a.token })).data).toEqual({ ok: true })
    expect((await call(`/businesses/${a.business.id}/games`, { token: a.token })).data).toEqual([])
    expect((await call(`/public/cards/NOEXISTE1234/games`)).status).toBe(404)
  })

  it('caja ve los premios ganados y los canjea una sola vez', async () => {
    const { token, business, program } = await setupProgram('juegos-caja@test.hn', SELLOS)
    const card = await newCard(token, program.id)
    // Todos los premios ganan: cada vuelta deja un cupón.
    const game = await ruleta(token, business.id)
    await act(token, card, { action: 'sello' })
    const won = await spin(card, game.id)
    expect(won.data.code).toMatch(/^[2-9A-Z]{6}$/)

    const prizes = await call(`/cards/${card}/prizes`, { token })
    expect(prizes.status).toBe(200)
    expect(prizes.data).toEqual([{ id: expect.any(String), game_name: 'Ruleta de la suerte', label: won.data.prize.label, code: won.data.code, created_at: expect.any(String) }])

    const intruder = await login('juegos-caja-intruso@test.hn')
    expect((await call(`/cards/${card}/prizes`, { token: intruder })).status).toBe(404)
    expect((await call(`/cards/${card}/prizes/${prizes.data[0].id}/redeem`, { method: 'POST', token: intruder })).status).toBe(404)

    const redeem = await call(`/cards/${card}/prizes/${prizes.data[0].id}/redeem`, { method: 'POST', token })
    expect(redeem.status).toBe(200)
    expect(redeem.data).toEqual({ ok: true })
    const twice = await call(`/cards/${card}/prizes/${prizes.data[0].id}/redeem`, { method: 'POST', token })
    expect(twice.status).toBe(409)
    expect((await call(`/cards/${card}/prizes/nada/redeem`, { method: 'POST', token })).status).toBe(404)
    expect((await call(`/cards/${card}/prizes`, { token })).data).toEqual([])

    const [listed] = (await call(`/businesses/${business.id}/games`, { token })).data
    expect(listed.stats).toEqual({ plays: 1, prizes_given: 1, redeemed: 1, tickets: 1, participants: 1 })
  })
})

describe('rifa', () => {
  it('boletos = visitas; el sorteo elige un ganador una sola vez', async () => {
    const { token, business, program } = await setupProgram('rifa@test.hn', SELLOS)
    const path = `/businesses/${business.id}/games`
    const rifa = (await call(path, { method: 'POST', token, json: { type: 'rifa', name: 'Rifa navideña', prize: 'Canasta navideña' } })).data
    const empty = await call(`/games/${rifa.id}/draw`, { method: 'POST', token })
    expect(empty.status).toBe(409)

    const andrea = await newCard(token, program.id, { customer_name: 'Andrea Paz' })
    const carlos = await newCard(token, program.id, { customer_name: 'Carlos Rivera' })
    await act(token, andrea, { action: 'sello' })
    await act(token, andrea, { action: 'sello' })
    await act(token, andrea, { action: 'sello' })
    await act(token, carlos, { action: 'sello' })

    const [g] = await publicGames(andrea)
    expect(g).toMatchObject({ type: 'rifa', prize: 'Canasta navideña', tickets: 3, spins: 0, winner: null, prizes: [] })
    expect((await spin(andrea, rifa.id)).status).toBe(400)
    const ruletaDraw = await call(`/games/${(await ruleta(token, business.id)).id}/draw`, { method: 'POST', token })
    expect(ruletaDraw.status).toBe(400)

    const draw = await call(`/games/${rifa.id}/draw`, { method: 'POST', token })
    expect(draw.status).toBe(200)
    expect(draw.data.total_tickets).toBe(4)
    expect(draw.data.participants).toBe(2)
    const winnerId = draw.data.winner.card_id
    expect([andrea, carlos]).toContain(winnerId)
    expect(draw.data.winner).toEqual({
      card_id: winnerId,
      customer_name: winnerId === andrea ? 'Andrea Paz' : 'Carlos Rivera',
      phone: expect.stringMatching(/^\+504\d{8}$/),
      tickets: winnerId === andrea ? 3 : 1,
    })
    expect((await call(`/games/${rifa.id}/draw`, { method: 'POST', token })).status).toBe(409)

    const listed = (await call(path, { token })).data.find((x: { id: string }) => x.id === rifa.id)
    expect(listed.winner).toEqual({ card_id: winnerId, customer_name: draw.data.winner.customer_name, phone: draw.data.winner.phone })
    expect(listed.drawn_at).toEqual(expect.any(String))
    expect(listed.stats).toMatchObject({ tickets: 4, participants: 2 })
    expect((await publicGames(andrea)).find((x: { id: string }) => x.id === rifa.id).winner).toBe(winnerId === andrea)
    expect((await publicGames(carlos)).find((x: { id: string }) => x.id === rifa.id).winner).toBe(winnerId === carlos)
  })
})
