import { Hono } from 'hono'
import type { Context } from 'hono'
import type { AppEnv, Card, Program } from './env'
import { ownedBusiness, ownedCard } from './access'
import { normalizeCardId } from './crypto'
import { fail } from './errors'
import { todayInHonduras } from './promotions'
import { int, text } from './rules'

// Ruleta y rifas de un negocio. Cada visita a una tarjeta (movimiento «sello» o «compra») desde que se creó el juego
// da 1 vuelta de ruleta o 1 boleto de rifa. Vueltas disponibles = visitas − jugadas de esa tarjeta en ese juego.
// Solo cuentan las tarjetas de los programas del mismo negocio. El azar sale de crypto.getRandomValues.

export type GameType = 'ruleta' | 'rifa'

export interface Game {
  id: string
  business_id: string
  type: GameType
  name: string
  prize: string | null
  draw_on: string | null
  active: number
  winner_card_id: string | null
  drawn_at: string | null
  created_at: string
}

export interface GamePrize {
  id: string
  game_id: string
  label: string
  weight: number
  color: string
  losing: number
  position: number
}

const MAX_GAMES = 10
const MIN_PRIZES = 2
const MAX_PRIZES = 10
const PRIZE_COLORS = ['#f48020', '#0177ba', '#16a34a', '#7c3aed', '#dc2626', '#0891b2', '#ca8a04', '#db2777', '#4b5563', '#65a30d']
const LOSING_COLOR = '#9ca3af'

/** Lo que cuenta como visita: da vueltas y boletos. */
export const VISIT_KINDS = "('sello', 'compra')"

/** Entero al azar en [0, max) sin sesgo de módulo. */
export function randomInt(max: number) {
  const limit = Math.floor(0x1_0000_0000 / max) * max
  const buf = new Uint32Array(1)
  do crypto.getRandomValues(buf)
  while (buf[0] >= limit)
  return buf[0] % max
}

/** Posición de un elemento al azar, con probabilidad proporcional a su peso (enteros ≥ 0, al menos uno > 0). */
export function pickWeighted(weights: number[]) {
  const total = weights.reduce((a, b) => a + b, 0)
  let r = randomInt(total)
  for (let i = 0; i < weights.length; i++) {
    if (r < weights[i]) return i
    r -= weights[i]
  }
  return weights.length - 1
}

// Sin 0/O, 1/I/L ni U, como el id de la tarjeta: se dicta en caja sin confusiones.
const COUPON_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'

/** Cupón de 6 caracteres para canjear un premio de la ruleta en caja. */
export const couponCode = () => Array.from({ length: 6 }, () => COUPON_ALPHABET[randomInt(COUPON_ALPHABET.length)]).join('')

const prizeJson = (p: GamePrize) => ({ id: p.id, label: p.label, weight: p.weight, color: p.color, losing: !!p.losing, position: p.position })

function parseDrawOn(value: unknown) {
  if (value === null || value === '' || value === undefined) return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    fail(400, 'La fecha del sorteo debe ser como 2026-12-20')
  }
  if (value < todayInHonduras()) fail(400, 'La fecha del sorteo ya pasó')
  return value
}

function parsePrizes(value: unknown) {
  if (!Array.isArray(value) || value.length < MIN_PRIZES || value.length > MAX_PRIZES) {
    fail(400, `La ruleta lleva de ${MIN_PRIZES} a ${MAX_PRIZES} premios`)
  }
  const prizes = value.map((raw, i) => {
    const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const losing = p.losing === true || p.losing === 1
    let color = losing ? LOSING_COLOR : PRIZE_COLORS[i % PRIZE_COLORS.length]
    if (p.color !== undefined && p.color !== null && p.color !== '') {
      if (typeof p.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(p.color)) fail(400, 'El color debe ser como #4f3fe0')
      color = p.color.toLowerCase()
    }
    return {
      label: text(p.label, 'el premio', { min: 1, max: 40 }),
      weight: p.weight === undefined ? 1 : int(p.weight, 'El peso del premio', 1, 1000),
      color,
      losing,
    }
  })
  if (prizes.every((p) => p.losing)) fail(400, 'La ruleta necesita al menos un premio que no sea «Sigue intentando»')
  return prizes
}

/** Los juegos de un negocio como los ve el dueño: con premios, ganador de la rifa y números. */
async function gamesJson(c: Context<AppEnv>, businessId: string, onlyId?: string) {
  const db = c.env.DB
  const filter = onlyId ? 'g.id = ?2' : '1'
  const params = onlyId ? [businessId, onlyId] : [businessId]
  const [{ results: games }, { results: prizes }] = await db.batch([
    db
      .prepare(
        `SELECT g.*, w.customer_name AS winner_name, w.phone AS winner_phone,
           (SELECT COUNT(*) FROM game_plays gp WHERE gp.game_id = g.id) AS plays,
           (SELECT COUNT(*) FROM game_plays gp WHERE gp.game_id = g.id AND gp.code IS NOT NULL) AS prizes_given,
           (SELECT COUNT(*) FROM game_plays gp WHERE gp.game_id = g.id AND gp.redeemed_at IS NOT NULL) AS redeemed,
           (SELECT COUNT(*) FROM movements m JOIN cards k ON k.id = m.card_id JOIN programs p ON p.id = k.program_id
             WHERE p.business_id = g.business_id AND m.kind IN ${VISIT_KINDS} AND m.created_at >= g.created_at) AS tickets,
           (SELECT COUNT(DISTINCT m.card_id) FROM movements m JOIN cards k ON k.id = m.card_id JOIN programs p ON p.id = k.program_id
             WHERE p.business_id = g.business_id AND m.kind IN ${VISIT_KINDS} AND m.created_at >= g.created_at) AS participants
         FROM games g LEFT JOIN cards w ON w.id = g.winner_card_id
         WHERE g.business_id = ?1 AND ${filter} ORDER BY g.created_at, g.rowid`,
      )
      .bind(...params),
    db
      .prepare(`SELECT gp.* FROM game_prizes gp JOIN games g ON g.id = gp.game_id WHERE g.business_id = ?1 AND ${filter} ORDER BY gp.position`)
      .bind(...params),
  ])
  type Row = Game & { winner_name: string | null; winner_phone: string | null; plays: number; prizes_given: number; redeemed: number; tickets: number; participants: number }
  return (games as Row[]).map((g) => ({
    id: g.id,
    type: g.type,
    name: g.name,
    prize: g.prize,
    draw_on: g.draw_on,
    active: !!g.active,
    created_at: g.created_at,
    drawn_at: g.drawn_at,
    winner: g.winner_card_id ? { card_id: g.winner_card_id, customer_name: g.winner_name, phone: g.winner_phone } : null,
    prizes: (prizes as GamePrize[]).filter((p) => p.game_id === g.id).map(prizeJson),
    stats: { plays: g.plays, prizes_given: g.prizes_given, redeemed: g.redeemed, tickets: g.tickets, participants: g.participants },
  }))
}

async function ownedGame(c: Context<AppEnv>, id: string) {
  const game = await c.env.DB.prepare('SELECT g.* FROM games g JOIN businesses b ON b.id = g.business_id WHERE g.id = ? AND b.owner_id = ?')
    .bind(id, c.var.user.id)
    .first<Game>()
  if (!game) fail(404, 'No encontramos ese juego')
  return game
}

// ——— Dueño: /businesses/:id/games ———

export const businessGameRoutes = new Hono<AppEnv>()

businessGameRoutes.get('/:id/games', async (c) => {
  const business = await ownedBusiness(c, c.req.param('id'))
  return c.json(await gamesJson(c, business.id))
})

businessGameRoutes.post('/:id/games', async (c) => {
  const business = await ownedBusiness(c, c.req.param('id'))
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const type = body.type as GameType
  if (type !== 'ruleta' && type !== 'rifa') fail(400, 'Elige el tipo de juego: ruleta o rifa')
  const name = text(body.name, 'el nombre del juego', { min: 2, max: 40 })
  const prizes = type === 'ruleta' ? parsePrizes(body.prizes) : []
  const prize = type === 'rifa' ? text(body.prize, 'el premio de la rifa', { min: 2, max: 60 }) : null
  const drawOn = type === 'rifa' ? parseDrawOn(body.draw_on) : null
  const count = (await c.env.DB.prepare('SELECT COUNT(*) AS n FROM games WHERE business_id = ?').bind(business.id).first<number>('n')) ?? 0
  if (count >= MAX_GAMES) fail(409, `Puedes tener hasta ${MAX_GAMES} juegos por negocio`)

  const id = crypto.randomUUID()
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO games (id, business_id, type, name, prize, draw_on) VALUES (?, ?, ?, ?, ?, ?)').bind(id, business.id, type, name, prize, drawOn),
    ...prizes.map((p, i) =>
      c.env.DB.prepare('INSERT INTO game_prizes (id, game_id, label, weight, color, losing, position) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(
        crypto.randomUUID(),
        id,
        p.label,
        p.weight,
        p.color,
        p.losing ? 1 : 0,
        i,
      ),
    ),
  ])
  return c.json((await gamesJson(c, business.id, id))[0], 201)
})

// ——— Dueño: /games/:id ———

export const gameRoutes = new Hono<AppEnv>()

// Cambiar el nombre o pausarlo. Solo cambia lo que viene.
gameRoutes.patch('/:id', async (c) => {
  const game = await ownedGame(c, c.req.param('id'))
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const name = body.name === undefined ? game.name : text(body.name, 'el nombre del juego', { min: 2, max: 40 })
  const active = body.active === undefined ? game.active : body.active ? 1 : 0
  await c.env.DB.prepare('UPDATE games SET name = ?, active = ? WHERE id = ?').bind(name, active, game.id).run()
  return c.json((await gamesJson(c, game.business_id, game.id))[0])
})

gameRoutes.delete('/:id', async (c) => {
  const game = await ownedGame(c, c.req.param('id'))
  await c.env.DB.prepare('DELETE FROM games WHERE id = ?').bind(game.id).run()
  return c.json({ ok: true })
})

// Sortear la rifa: gana una tarjeta al azar, con tantas oportunidades como boletos (visitas) tenga.
gameRoutes.post('/:id/draw', async (c) => {
  const game = await ownedGame(c, c.req.param('id'))
  if (game.type !== 'rifa') fail(400, 'Solo las rifas se sortean')
  if (game.drawn_at) fail(409, 'Esta rifa ya se sorteó')
  const { results } = await c.env.DB.prepare(
    `SELECT k.id AS card_id, k.customer_name, k.phone, COUNT(*) AS tickets
     FROM movements m JOIN cards k ON k.id = m.card_id JOIN programs p ON p.id = k.program_id
     WHERE p.business_id = ? AND m.kind IN ${VISIT_KINDS} AND m.created_at >= ?
     GROUP BY k.id ORDER BY k.id`,
  )
    .bind(game.business_id, game.created_at)
    .all<{ card_id: string; customer_name: string; phone: string; tickets: number }>()
  const total = results.reduce((a, r) => a + r.tickets, 0)
  if (!total) fail(409, 'Todavía no hay boletos para sortear')
  const winner = results[pickWeighted(results.map((r) => r.tickets))]
  const { meta } = await c.env.DB.prepare('UPDATE games SET winner_card_id = ?, drawn_at = ? WHERE id = ? AND drawn_at IS NULL')
    .bind(winner.card_id, new Date().toISOString(), game.id)
    .run()
  if (!meta.changes) fail(409, 'Esta rifa ya se sorteó')
  return c.json({ winner, total_tickets: total, participants: results.length })
})

// ——— Caja: los premios de ruleta de una tarjeta, /cards/:id/prizes ———

export const cardPrizeRoutes = new Hono<AppEnv>()

cardPrizeRoutes.get('/:id/prizes', async (c) => {
  const card = await ownedCard(c, c.req.param('id'))
  const { results } = await c.env.DB.prepare(
    `SELECT gp.id, g.name AS game_name, gp.label, gp.code, gp.created_at FROM game_plays gp JOIN games g ON g.id = gp.game_id
     WHERE gp.card_id = ? AND gp.code IS NOT NULL AND gp.redeemed_at IS NULL ORDER BY gp.created_at DESC`,
  )
    .bind(card.id)
    .all()
  return c.json(results)
})

cardPrizeRoutes.post('/:id/prizes/:playId/redeem', async (c) => {
  const card = await ownedCard(c, c.req.param('id'))
  const playId = c.req.param('playId')
  const { meta } = await c.env.DB.prepare(
    'UPDATE game_plays SET redeemed_at = ? WHERE id = ? AND card_id = ? AND code IS NOT NULL AND redeemed_at IS NULL',
  )
    .bind(new Date().toISOString(), playId, card.id)
    .run()
  if (!meta.changes) {
    const play = await c.env.DB.prepare('SELECT redeemed_at FROM game_plays WHERE id = ? AND card_id = ? AND code IS NOT NULL')
      .bind(playId, card.id)
      .first<{ redeemed_at: string | null }>()
    if (!play) fail(404, 'No encontramos ese premio en esta tarjeta')
    fail(409, 'Este premio ya se canjeó')
  }
  return c.json({ ok: true })
})

// ——— Cliente (público): /public/cards/:id/games. El id de la tarjeta es el secreto, como en /public/cards/:id ———

export const publicGameRoutes = new Hono<AppEnv>()

async function publicCard(c: Context<AppEnv>, rawId: string) {
  const card = await c.env.DB.prepare(
    'SELECT k.id, p.business_id FROM cards k JOIN programs p ON p.id = k.program_id WHERE k.id = ?',
  )
    .bind(normalizeCardId(rawId))
    .first<Pick<Card, 'id'> & Pick<Program, 'business_id'>>()
  if (!card) fail(404, 'No encontramos esa tarjeta')
  return card
}

/** Visitas de la tarjeta desde que se creó el juego, menos sus jugadas: las vueltas que le quedan. */
const SPINS_SQL = `(SELECT COUNT(*) FROM movements m WHERE m.card_id = ?1 AND m.kind IN ${VISIT_KINDS} AND m.created_at >= g.created_at)`
const PLAYS_SQL = `(SELECT COUNT(*) FROM game_plays gp WHERE gp.card_id = ?1 AND gp.game_id = g.id)`

publicGameRoutes.get('/cards/:id/games', async (c) => {
  const card = await publicCard(c, c.req.param('id'))
  const db = c.env.DB
  const [{ results: games }, { results: prizes }] = await db.batch([
    db
      .prepare(`SELECT g.*, ${SPINS_SQL} AS visits, ${PLAYS_SQL} AS plays FROM games g WHERE g.business_id = ?2 AND g.active = 1 ORDER BY g.created_at, g.rowid`)
      .bind(card.id, card.business_id),
    db
      .prepare('SELECT gp.* FROM game_prizes gp JOIN games g ON g.id = gp.game_id WHERE g.business_id = ? AND g.active = 1 ORDER BY gp.position')
      .bind(card.business_id),
  ])
  return c.json(
    (games as (Game & { visits: number; plays: number })[]).map((g) => ({
      id: g.id,
      type: g.type,
      name: g.name,
      prize: g.prize,
      draw_on: g.draw_on,
      prizes: (prizes as GamePrize[]).filter((p) => p.game_id === g.id).map((p) => ({ id: p.id, label: p.label, color: p.color, losing: !!p.losing })),
      spins: g.type === 'ruleta' ? Math.max(0, g.visits - g.plays) : 0,
      tickets: g.type === 'rifa' ? g.visits : 0,
      winner: g.type === 'rifa' && g.drawn_at ? g.winner_card_id === card.id : null,
    })),
  )
})

// Girar la ruleta: el premio sale al azar según su peso y la jugada solo se guarda si le quedan vueltas (en la misma
// sentencia, así dos giros al mismo tiempo no gastan la misma vuelta).
publicGameRoutes.post('/cards/:id/games/:gameId/spin', async (c) => {
  const card = await publicCard(c, c.req.param('id'))
  const db = c.env.DB
  const game = await db.prepare('SELECT * FROM games WHERE id = ? AND business_id = ? AND active = 1').bind(c.req.param('gameId'), card.business_id).first<Game>()
  if (!game) fail(404, 'No encontramos ese juego')
  if (game.type !== 'ruleta') fail(400, 'Este juego no es una ruleta')
  const { results: prizes } = await db.prepare('SELECT * FROM game_prizes WHERE game_id = ? ORDER BY position').bind(game.id).all<GamePrize>()
  if (!prizes.length) fail(409, 'Esta ruleta no tiene premios')

  const index = pickWeighted(prizes.map((p) => p.weight))
  const prize = prizes[index]
  const code = prize.losing ? null : couponCode()
  const [{ meta }, left] = await db.batch<{ spins: number }>([
    db
      .prepare(
        `INSERT INTO game_plays (id, game_id, card_id, prize_id, label, code, created_at)
         SELECT ?4, ?2, ?1, ?5, ?6, ?7, ?8
         WHERE (SELECT COUNT(*) FROM movements m WHERE m.card_id = ?1 AND m.kind IN ${VISIT_KINDS} AND m.created_at >= ?3)
             > (SELECT COUNT(*) FROM game_plays gp WHERE gp.card_id = ?1 AND gp.game_id = ?2)`,
      )
      .bind(card.id, game.id, game.created_at, crypto.randomUUID(), prize.id, prize.label, code, new Date().toISOString()),
    db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM movements m WHERE m.card_id = ?1 AND m.kind IN ${VISIT_KINDS} AND m.created_at >= ?3)
              - (SELECT COUNT(*) FROM game_plays gp WHERE gp.card_id = ?1 AND gp.game_id = ?2) AS spins`,
      )
      .bind(card.id, game.id, game.created_at),
  ])
  if (!meta.changes) fail(409, 'No tienes vueltas')
  return c.json({
    prize: { id: prize.id, label: prize.label, color: prize.color, losing: !!prize.losing },
    index,
    code,
    spins: Math.max(0, left.results[0]?.spins ?? 0),
  })
})
