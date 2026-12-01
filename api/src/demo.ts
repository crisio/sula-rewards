import { Hono } from 'hono'
import type { AppEnv } from './env'
import { randomCardId, randomToken } from './crypto'
import { fail } from './errors'
import { slugify } from './businesses'
import { couponCode } from './games'
import { todayInHonduras } from './promotions'

// Datos de ejemplo para presentar una marca (por ejemplo, ClinPays Rewards) sin tener que capturar todo a mano.
// POST /demo/seed solo existe con DEMO_SEED = "true" (vars de la marca en wrangler.jsonc); en Sula Rewards responde 404.
// Crea tres comercios del usuario con programas, 90 días de clientes e historial (más visitas en fines de semana y
// quincenas), canjes, usos de saldo, promociones, una ruleta en cada uno y una rifa en Café La Ceiba, y una tarjeta
// suya como cliente para que la pestaña Tarjetas no salga vacía. La demo abierta (src/demoOpen.ts) usa este mismo
// código para la cuenta compartida y una red de 6 comercios más. Todo es ficticio.
//
// Rápido: todo se arma en memoria y entra en un solo db.batch con INSERT de varias filas. Los valores van escritos en
// el SQL (D1 acepta a lo más 100 parámetros por sentencia); todos salen de aquí y pasan por lit(), que escapa comillas.

const MAX_BUSINESSES = 5
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** Hasta dónde llega el historial. */
const HISTORY_DAYS = 90

type ProgramSeed = {
  type: 'sellos' | 'puntos' | 'cashback' | 'giftcard'
  name: string
  color: string
  reward?: string
  stamps_goal?: number
  points_per_100?: number
  reward_points?: number
  cashback_bp?: number
  /** El diseño de la tarjeta (src/cardDesign.ts): lo que falte queda por defecto. */
  design?: { stamp_icon?: string; reward_icon?: string; pattern?: string; logo_text?: string; member_label?: string; text_color?: string }
}

export type BusinessSeed = {
  name: string
  category: string
  city: string
  programs: ProgramSeed[]
  promotions: { title: string; body: string; days?: number }[]
  /** Qué tan seguido vuelven los clientes (1 ≈ una cafetería de barrio). */
  rate: number
  /** Una compra, en lempiras: de [0] a [1]. */
  ticket: [number, number]
  /** Hace cuántos días se dio de alta el negocio. */
  age: number
  /** Ruleta «Ruleta de la suerte» (y en Café La Ceiba, la «Rifa navideña» y la tarjeta de ejemplo de /demo/info). */
  ruleta?: boolean
  rifa?: boolean
  sample?: boolean
  /** Dueño ficticio (solo los comercios de la red de la demo abierta). */
  owner?: string
}

export const DEMO_BUSINESSES: BusinessSeed[] = [
  {
    name: 'Café La Ceiba',
    category: 'Cafetería',
    city: 'San Pedro Sula',
    programs: [{ type: 'sellos', name: 'Tarjeta de café', color: '#f48020', reward: 'Café gratis', stamps_goal: 8, design: { stamp_icon: 'cafe', pattern: 'circulos', member_label: 'Miembro' } }],
    promotions: [{ title: '2×1 en lattes los martes', body: 'De 2 a 5 pm, pagando con tu link de ClinPays o en caja.', days: 21 }],
    rate: 1.1,
    ticket: [45, 180],
    age: 120,
    ruleta: true,
    rifa: true,
    sample: true,
  },
  {
    name: 'Restaurante El Fogón',
    category: 'Restaurante',
    city: 'San Pedro Sula',
    programs: [
      { type: 'puntos', name: 'Puntos El Fogón', color: '#0177ba', reward: 'Almuerzo ejecutivo gratis', points_per_100: 10, reward_points: 500, design: { pattern: 'rayas' } },
      { type: 'giftcard', name: 'Tarjeta de regalo', color: '#262626', design: { pattern: 'circulos' } },
    ],
    promotions: [{ title: 'Almuerzo ejecutivo + refresco a L 149', body: 'De lunes a viernes, de 11 am a 3 pm.' }],
    rate: 0.7,
    ticket: [120, 650],
    age: 118,
    ruleta: true,
  },
  {
    name: 'Farmacia La Esperanza',
    category: 'Farmacia',
    city: 'San Pedro Sula',
    programs: [{ type: 'cashback', name: 'Cashback Esperanza', color: '#16a34a', cashback_bp: 300, design: { pattern: 'puntos' } }],
    promotions: [{ title: '5 % de vuelta en vitaminas', body: 'Todo el mes en vitaminas y suplementos.', days: 30 }],
    rate: 0.5,
    ticket: [80, 1200],
    age: 115,
    ruleta: true,
  },
]

/** La red de comercios de la demo abierta: cada uno con su dueño ficticio (red-N@demo.invalid). */
export const NETWORK_BUSINESSES: BusinessSeed[] = [
  {
    name: 'Pizzería Napoli',
    category: 'Restaurante',
    city: 'San Pedro Sula',
    owner: 'Marco Bonilla',
    programs: [{ type: 'sellos', name: 'Club Napoli', color: '#fde2d4', reward: 'Pizza mediana gratis', stamps_goal: 10, design: { stamp_icon: 'pizza', reward_icon: 'corona', pattern: 'rayas', logo_text: 'CLUB', member_label: 'Socio' } }],
    promotions: [{ title: 'Martes de pizza mediana a L 199', body: 'Todos los martes, en mesa o para llevar.', days: 30 }],
    rate: 0.6,
    ticket: [180, 650],
    age: 110,
  },
  {
    name: 'Boutique Amaranto',
    category: 'Boutique',
    city: 'Tegucigalpa',
    owner: 'Ana Lucía Amaya',
    programs: [
      { type: 'cashback', name: 'Amaranto Cashback', color: '#9d174d', cashback_bp: 500, design: { pattern: 'circulos', member_label: 'Clienta VIP' } },
      { type: 'giftcard', name: 'Tarjeta de regalo Amaranto', color: '#3f3f46' },
    ],
    promotions: [{ title: '20 % en la nueva colección', body: 'Vestidos y blusas de temporada.', days: 14 }],
    rate: 0.25,
    ticket: [450, 3500],
    age: 100,
  },
  {
    name: 'Colegio Bilingüe del Valle',
    category: 'Colegio',
    city: 'San Pedro Sula',
    owner: 'Roberto Mejía',
    programs: [{ type: 'puntos', name: 'Puntos Del Valle', color: '#1d4ed8', reward: 'Kit de útiles escolares', points_per_100: 5, reward_points: 400 }],
    promotions: [{ title: 'Matrícula 2027 con 10 % de descuento', body: 'Pagando la matrícula antes del 31 de enero.', days: 60 }],
    rate: 0.3,
    ticket: [150, 1500],
    age: 95,
  },
  {
    name: 'Inmobiliaria Río Blanco',
    category: 'Inmobiliaria',
    city: 'San Pedro Sula',
    owner: 'Karla Rivera',
    programs: [{ type: 'cashback', name: 'Cashback Río Blanco', color: '#0f766e', cashback_bp: 100 }],
    promotions: [{ title: 'Sin prima en apartamentos Río Blanco', body: 'Financiamiento directo hasta 20 años.', days: 45 }],
    rate: 0.1,
    ticket: [3500, 18000],
    age: 60,
  },
  {
    name: 'Seguros del Norte',
    category: 'Seguros',
    city: 'Tegucigalpa',
    owner: 'Fernando Zelaya',
    programs: [{ type: 'puntos', name: 'Puntos Norte', color: '#1e3a8a', reward: 'Revisión de vehículo gratis', points_per_100: 2, reward_points: 1000 }],
    promotions: [{ title: 'Seguro de auto: primer mes gratis', body: 'Al contratar tu póliza en diciembre.', days: 30 }],
    rate: 0.12,
    ticket: [900, 6500],
    age: 25,
  },
  {
    name: 'Súper La Colonia Express',
    category: 'Supermercado',
    city: 'La Ceiba',
    owner: 'Patricia Fúnez',
    programs: [{ type: 'cashback', name: 'Ahorro Express', color: '#15803d', cashback_bp: 200 }],
    promotions: [{ title: 'Miércoles de frutas y verduras', body: '15 % en frutas y verduras todos los miércoles.', days: 21 }],
    rate: 1,
    ticket: [200, 2800],
    age: 12,
  },
]

/** Los 6 premios de la «Ruleta de la suerte» (en el orden de la rueda). */
export const RULETA_PRIZES = [
  { label: 'Café gratis', weight: 10, color: '#f48020', losing: false },
  { label: '10 % de descuento', weight: 20, color: '#0177ba', losing: false },
  { label: 'Sigue intentando', weight: 25, color: '#9ca3af', losing: true },
  { label: 'Postre gratis', weight: 10, color: '#16a34a', losing: false },
  { label: '2×1 en tu próxima visita', weight: 10, color: '#7c3aed', losing: false },
  { label: 'Sigue intentando', weight: 25, color: '#6b7280', losing: true },
]

/** Celular de la tarjeta de ejemplo de /demo/info (Café La Ceiba) y de la tarjeta del dueño como cliente. */
export const SAMPLE_PHONE = '+50499990000'
const OWN_PHONE = '+50499998888'

const FIRST_NAMES = ['Andrea', 'Carlos', 'María José', 'Luis Fernando', 'Daniela', 'José Antonio', 'Gabriela', 'Kevin', 'Sofía', 'Ricardo', 'Valeria', 'Jorge', 'Paola', 'Óscar', 'Fernanda', 'Mario', 'Alejandra', 'Héctor', 'Lucía', 'Diego', 'Karla', 'Francisco', 'Isabel', 'Javier']
const LAST_NAMES = ['Paz', 'Rivera', 'Banegas', 'Mejía', 'Castro', 'Reyes', 'Zelaya', 'Martínez', 'Hernández', 'Funes', 'López', 'Aguilar', 'Flores', 'Romero', 'Ortiz', 'Cáceres', 'Maradiaga', 'Bonilla', 'Sierra', 'Valladares']

/** Números al azar pero siempre los mismos (la demo sale igual cada vez). */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** Un valor escrito en el SQL: número entero, texto con las comillas escapadas (y sin caracteres de control) o NULL. */
const lit = (v: string | number | null | undefined) =>
  v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(Math.round(v)) : `'${v.replace(/[\u0000-\u001f]/g, ' ').replace(/'/g, "''")}'`
const tuple = (...values: (string | number | null | undefined)[]) => `(${values.map(lit).join(', ')})`
const iso = (ms: number) => new Date(ms).toISOString()

// En este orden, para que cada fila encuentre a la que apunta (las llaves foráneas se revisan en cada INSERT).
const COLUMNS = {
  businesses: 'id, owner_id, name, slug, category, city, created_at',
  programs: 'id, business_id, type, name, color, reward, stamps_goal, points_per_100, reward_points, cashback_bp, created_at, text_color, stamp_icon, reward_icon, pattern, logo_text, member_label',
  cards: 'id, program_id, customer_name, phone, stamps, rewards, points, balance_cents, apple_token, created_at, updated_at, user_id',
  movements: 'id, card_id, kind, stamps, rewards, points, cents, purchase_cents, by_user, created_at',
  promotions: 'id, business_id, title, body, ends_on, created_at',
  games: 'id, business_id, type, name, prize, draw_on, created_at',
  game_prizes: 'id, game_id, label, weight, color, losing, position',
  game_plays: 'id, game_id, card_id, prize_id, label, code, redeemed_at, created_at',
}
type Table = keyof typeof COLUMNS

/** INSERT de varias filas, partidos en sentencias de menos de ~60 KB (D1 acepta hasta 100 KB). */
function toStatements(rows: Record<Table, string[]>) {
  const out: string[] = []
  for (const table of Object.keys(COLUMNS) as Table[]) {
    let chunk: string[] = []
    let size = 0
    const flush = () => {
      if (chunk.length) out.push(`INSERT INTO ${table} (${COLUMNS[table]}) VALUES ${chunk.join(',\n')}`)
      chunk = []
      size = 0
    }
    for (const row of rows[table]) {
      if (size + row.length > 60_000) flush()
      chunk.push(row)
      size += row.length + 2
    }
    flush()
  }
  return out
}

export interface SeedPlan {
  ownerId: string
  businesses: { id: string; slug: string; seed: BusinessSeed }[]
  /** Nombre de la tarjeta del dueño como cliente en su primer programa (pestaña Tarjetas). */
  ownCard?: string
}

/** Cuánto más vienen ese día: fines de semana y quincenas (15, 16, último y primero del mes). */
function dayBoosts(todayStart: number, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(todayStart - (count - 1 - i) * DAY - 6 * HOUR) // medianoche de Honduras, en UTC
    const date = d.getUTCDate()
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
    const weekday = d.getUTCDay()
    let boost = weekday === 6 ? 1.8 : weekday === 0 ? 1.6 : weekday === 5 ? 1.3 : 1
    if (date === 15 || date === 16 || date === last || date === 1) boost *= 1.6
    return boost
  })
}

/** Las sentencias que siembran los comercios de cada plan con 90 días de historial. */
export function seedStatements(plans: SeedPlan[], now: number, seed: number) {
  const rand = seeded(seed)
  const rows = Object.fromEntries(Object.keys(COLUMNS).map((t) => [t, []])) as unknown as Record<Table, string[]>
  const today = todayInHonduras(now)
  const todayStart = Date.parse(`${today}T06:00:00.000Z`)
  const DAYS = HISTORY_DAYS + 1
  const firstDayStart = todayStart - (DAYS - 1) * DAY
  const boosts = dayBoosts(todayStart, DAYS)
  const lastAt = now - MINUTE
  const gameStart = now - HISTORY_DAYS * DAY - HOUR
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)]
  let programIndex = 0

  for (const plan of plans) {
    plan.businesses.forEach(({ id: businessId, slug, seed: s }, businessIndex) => {
      const createdAt = now - s.age * DAY
      rows.businesses.push(tuple(businessId, plan.ownerId, s.name, slug, s.category, s.city, iso(createdAt)))
      // Las visitas de cada tarjeta del negocio (para las jugadas de la ruleta).
      const visitsByCard: { cardId: string; times: number[]; sample: boolean }[] = []

      s.programs.forEach((p, programPosition) => {
        const programId = crypto.randomUUID()
        const pIndex = programIndex++ % 90
        rows.programs.push(
          tuple(
            programId,
            businessId,
            p.type,
            p.name,
            p.color,
            p.reward,
            p.stamps_goal,
            p.points_per_100,
            p.reward_points,
            p.cashback_bp,
            iso(createdAt),
            p.design?.text_color,
            p.design?.stamp_icon,
            p.design?.reward_icon,
            p.design?.pattern,
            p.design?.logo_text,
            p.design?.member_label,
          ),
        )

        /** Una tarjeta con su alta y sus movimientos; el saldo final es la suma de los movimientos. */
        const card = (o: { name: string; phone: string; start: number; lambda: number; until?: number; userId?: string; sample?: boolean }) => {
          const cardId = randomCardId()
          let stamps = 0
          let rewards = 0
          let points = 0
          let balance = 0
          let n = 0
          let updated = o.start
          const times: number[] = []
          const move = (kind: string, at: number, d: { stamps?: number; rewards?: number; points?: number; cents?: number; purchase?: number }) => {
            rows.movements.push(tuple(`${cardId}-${n++}`, cardId, kind, d.stamps ?? 0, d.rewards ?? 0, d.points ?? 0, d.cents ?? 0, d.purchase ?? null, plan.ownerId, iso(at)))
            updated = at
          }
          const purchase = () => (s.ticket[0] + Math.floor(rand() * (s.ticket[1] - s.ticket[0]))) * 100 + (rand() < 0.5 ? 50 : 0)

          if (p.type === 'giftcard') {
            balance = pick([30_000, 50_000, 75_000, 100_000])
            move('alta', o.start, { cents: balance })
          } else move('alta', o.start, {})

          const firstDay = Math.max(0, Math.floor((o.start - firstDayStart) / DAY))
          for (let i = firstDay; i < DAYS; i++) {
            if (rand() >= Math.min(0.9, o.lambda * boosts[i])) continue
            let at = firstDayStart + i * DAY + Math.floor((8 + rand() * 12) * HOUR) // de 8 am a 8 pm
            if (at <= o.start) at = o.start + 20 * MINUTE
            if (at > lastAt || at > (o.until ?? lastAt)) continue
            switch (p.type) {
              case 'sellos': {
                if (rewards > 0 && rand() < 0.7) {
                  rewards -= 1
                  move('canje', at - MINUTE, { rewards: -1 })
                }
                stamps += 1
                const won = stamps >= p.stamps_goal! ? 1 : 0
                if (won) {
                  stamps = 0
                  rewards += 1
                }
                move('sello', at, { stamps: 1, rewards: won })
                times.push(at)
                break
              }
              case 'puntos': {
                const amount = purchase()
                const earned = Math.floor((amount * p.points_per_100!) / 10_000)
                points += earned
                move('compra', at, { points: earned, purchase: amount })
                times.push(at)
                if (points >= p.reward_points! && rand() < 0.6) {
                  points -= p.reward_points!
                  move('canje', at + MINUTE, { points: -p.reward_points! })
                }
                break
              }
              case 'cashback': {
                if (balance >= 2_000 && rand() < 0.25) {
                  const used = Math.max(100, Math.floor((balance * (0.3 + rand() * 0.7)) / 100) * 100)
                  balance -= used
                  move('uso', at - MINUTE, { cents: -used })
                }
                const amount = purchase()
                const earned = Math.floor((amount * p.cashback_bp!) / 10_000)
                balance += earned
                move('compra', at, { cents: earned, purchase: amount })
                times.push(at)
                break
              }
              case 'giftcard': {
                if (rand() < 0.15) {
                  const added = pick([20_000, 30_000, 50_000])
                  balance += added
                  move('recarga', at - MINUTE, { cents: added })
                }
                if (balance > 0) {
                  const used = Math.min(balance, (100 + Math.floor(rand() * 400)) * 100)
                  balance -= used
                  move('uso', at, { cents: -used })
                }
                break
              }
            }
          }
          rows.cards.push(tuple(cardId, programId, o.name, o.phone, stamps, rewards, points, balance, randomToken(), iso(o.start), updated, o.userId ?? null))
          visitsByCard.push({ cardId, times, sample: !!o.sample })
        }

        // 20 a 30 clientes por programa, dados de alta desde que abrió el negocio (o hace 90 días), con distintas
        // costumbres: unos vienen seguido y otros casi nunca. Las gift cards se usan poco.
        const opened = Math.max(createdAt + HOUR, now - HISTORY_DAYS * DAY)
        const howMany = 20 + Math.floor(rand() * 11)
        for (let i = 0; i < howMany; i++) {
          const name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`
          const phone = `+5049${String(pIndex).padStart(2, '0')}${String(i).padStart(2, '0')}${String(Math.floor(rand() * 1000)).padStart(3, '0')}`
          // Más clientes viejos que nuevos (r²), y la mayoría viene poco: unos pocos son muy fieles (r·r).
          const r = rand()
          const start = opened + Math.floor(r * r * Math.max(HOUR, now - 2 * HOUR - opened))
          const lambda = p.type === 'giftcard' ? 0.05 : s.rate * (0.08 + 0.4 * rand() * rand())
          // Uno de cada cuatro deja de venir en algún momento (para que no todos salgan activos).
          const until = rand() < 0.25 ? start + Math.floor(rand() * (now - start)) : undefined
          card({ name, phone, start, lambda, until })
        }
        if (programPosition === 0 && s.sample) {
          card({ name: 'Andrea Paz', phone: SAMPLE_PHONE, start: now - (HISTORY_DAYS - 1) * DAY, lambda: 0.25, sample: true })
        }
        if (programPosition === 0 && businessIndex === 0 && plan.ownCard) {
          card({ name: plan.ownCard, phone: OWN_PHONE, start: now - 60 * DAY, lambda: 0.15, userId: plan.ownerId })
        }
      })

      for (const promo of s.promotions) {
        const ends = promo.days ? new Date(Date.parse(`${today}T00:00:00Z`) + promo.days * DAY).toISOString().slice(0, 10) : null
        rows.promotions.push(tuple(crypto.randomUUID(), businessId, promo.title, promo.body, ends, iso(now - Math.floor((1 + rand() * 20) * DAY))))
      }

      if (s.ruleta) {
        const gameId = crypto.randomUUID()
        rows.games.push(tuple(gameId, businessId, 'ruleta', 'Ruleta de la suerte', null, null, iso(gameStart)))
        const prizeIds = RULETA_PRIZES.map((prize, position) => {
          const prizeId = crypto.randomUUID()
          rows.game_prizes.push(tuple(prizeId, gameId, prize.label, prize.weight, prize.color, prize.losing ? 1 : 0, position))
          return prizeId
        })
        const total = RULETA_PRIZES.reduce((a, p) => a + p.weight, 0)
        // Jugadas pasadas: cada una poco después de una visita, nunca más que las visitas. A la tarjeta de ejemplo le
        // quedan vueltas para girar en la demo.
        for (const { cardId, times, sample } of visitsByCard) {
          const plays = sample ? Math.min(4, Math.max(0, times.length - 3)) : Math.floor(times.length * rand() * 0.6)
          for (let j = 0; j < plays; j++) {
            const at = times[j] + 10 * MINUTE
            if (at > lastAt) break
            let r = rand() * total
            const index = Math.max(0, RULETA_PRIZES.findIndex((p) => (r -= p.weight) < 0))
            const prize = RULETA_PRIZES[index]
            const redeemedAt = !prize.losing && rand() < 0.65 ? at + Math.floor((1 + rand() * 4) * DAY) : null
            rows.game_plays.push(
              tuple(
                crypto.randomUUID(),
                gameId,
                cardId,
                prizeIds[index],
                prize.label,
                prize.losing ? null : couponCode(),
                redeemedAt && redeemedAt <= lastAt ? iso(redeemedAt) : null,
                iso(at),
              ),
            )
          }
        }
      }
      if (s.rifa) {
        // Sorteo el 20 de diciembre (el de este año, o el del próximo si ya pasó).
        const year = Number(today.slice(0, 4))
        const drawOn = today <= `${year}-12-20` ? `${year}-12-20` : `${year + 1}-12-20`
        rows.games.push(tuple(crypto.randomUUID(), businessId, 'rifa', 'Rifa navideña', 'Canasta navideña', drawOn, iso(gameStart)))
      }
    })
  }
  return toStatements(rows)
}

/** Siembra los planes en un solo batch (una transacción: si algo falla, no queda nada a medias). */
export async function runSeed(db: D1Database, plans: SeedPlan[], seed: number) {
  const statements = seedStatements(plans, Date.now(), seed)
  if (statements.length) await db.batch(statements.map((sql) => db.prepare(sql)))
}

/** Enlaces libres para /unete/<slug>: el nombre tal cual o, si ya existe, con un número. */
export async function pickSlugs(db: D1Database, names: string[]) {
  const slugs: (string | null)[] = names.map(() => null)
  for (let attempt = 0; attempt < 5 && slugs.includes(null); attempt++) {
    const wanted = names.map((name, i) => (slugs[i] ? null : attempt === 0 ? slugify(name) : `${slugify(name)}-${Math.floor(100 + Math.random() * 900)}`))
    const candidates = wanted.filter((s): s is string => !!s)
    const { results } = await db
      .prepare(`SELECT slug FROM businesses WHERE slug IN (${candidates.map(() => '?').join(', ')})`)
      .bind(...candidates)
      .all<{ slug: string }>()
    const taken = new Set(results.map((r) => r.slug))
    wanted.forEach((slug, i) => {
      if (slug && !taken.has(slug) && !slugs.includes(slug)) slugs[i] = slug
    })
  }
  if (slugs.includes(null)) fail(409, 'No pudimos crear los comercios de ejemplo. Intenta de nuevo.')
  return slugs as string[]
}

export const demoRoutes = new Hono<AppEnv>()

demoRoutes.post('/seed', async (c) => {
  if (c.env.DEMO_SEED !== 'true') fail(404, 'No encontrado')
  const db = c.env.DB
  const user = c.var.user
  const count = (await db.prepare('SELECT COUNT(*) AS n FROM businesses WHERE owner_id = ?').bind(user.id).first<number>('n')) ?? 0
  if (count + DEMO_BUSINESSES.length > MAX_BUSINESSES) {
    fail(409, `Para cargar los ${DEMO_BUSINESSES.length} comercios de ejemplo necesitas tener ${MAX_BUSINESSES - DEMO_BUSINESSES.length} negocios o menos.`)
  }
  const slugs = await pickSlugs(db, DEMO_BUSINESSES.map((b) => b.name))
  const businesses = DEMO_BUSINESSES.map((seed, i) => ({ id: crypto.randomUUID(), slug: slugs[i], seed }))
  await runSeed(db, [{ ownerId: user.id, businesses, ownCard: user.full_name || 'Cliente de prueba' }], 20261201 + count)
  return c.json({ businesses: businesses.map((b) => ({ id: b.id, name: b.seed.name, slug: b.slug })) }, 201)
})
