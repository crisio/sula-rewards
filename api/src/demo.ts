import { Hono } from 'hono'
import type { AppEnv } from './env'
import { randomCardId, randomToken } from './crypto'
import { fail } from './errors'
import { slugify } from './businesses'

// Datos de ejemplo para presentar una marca (por ejemplo, ClinPays Rewards) sin tener que capturar todo a mano.
// Solo existe con DEMO_SEED = "true" (vars de la marca en wrangler.jsonc); en Sula Rewards responde 404.
// Crea tres comercios del usuario con programas, clientes con historial y promociones, y una tarjeta suya como
// cliente para que la pestaña Tarjetas no salga vacía. Los comercios, clientes y celulares son ficticios.

const MAX_BUSINESSES = 5
const DAY = 24 * 60 * 60 * 1000

type ProgramSeed = {
  type: 'sellos' | 'puntos' | 'cashback' | 'giftcard'
  name: string
  color: string
  reward?: string
  stamps_goal?: number
  points_per_100?: number
  reward_points?: number
  cashback_bp?: number
}

type BusinessSeed = {
  name: string
  category: string
  programs: ProgramSeed[]
  promotions: { title: string; body: string; days?: number }[]
}

export const DEMO_BUSINESSES: BusinessSeed[] = [
  {
    name: 'Café La Ceiba',
    category: 'Cafetería',
    programs: [{ type: 'sellos', name: 'Tarjeta de café', color: '#f48020', reward: 'Café gratis', stamps_goal: 8 }],
    promotions: [{ title: '2×1 en lattes los martes', body: 'De 2 a 5 pm, pagando con tu link de ClinPays o en caja.', days: 21 }],
  },
  {
    name: 'Restaurante El Fogón',
    category: 'Restaurante',
    programs: [
      { type: 'puntos', name: 'Puntos El Fogón', color: '#0177ba', reward: 'Almuerzo ejecutivo gratis', points_per_100: 10, reward_points: 500 },
      { type: 'giftcard', name: 'Tarjeta de regalo', color: '#262626' },
    ],
    promotions: [{ title: 'Almuerzo ejecutivo + refresco a L 149', body: 'De lunes a viernes, de 11 am a 3 pm.' }],
  },
  {
    name: 'Farmacia La Esperanza',
    category: 'Farmacia',
    programs: [{ type: 'cashback', name: 'Cashback Esperanza', color: '#16a34a', cashback_bp: 300 }],
    promotions: [{ title: '5 % de vuelta en vitaminas', body: 'Todo el mes en vitaminas y suplementos.', days: 30 }],
  },
]

const CUSTOMERS = [
  'Andrea Paz',
  'Carlos Rivera',
  'María José Banegas',
  'Luis Fernando Mejía',
  'Daniela Castro',
  'José Antonio Reyes',
  'Gabriela Zelaya',
  'Kevin Martínez',
  'Sofía Hernández',
  'Ricardo Funes',
]

/** Números al azar pero siempre los mismos (la demo sale igual cada vez). */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

type Stmt = D1PreparedStatement

export const demoRoutes = new Hono<AppEnv>()

demoRoutes.post('/seed', async (c) => {
  if (c.env.DEMO_SEED !== 'true') fail(404, 'No encontrado')
  const db = c.env.DB
  const user = c.var.user
  const count = (await db.prepare('SELECT COUNT(*) AS n FROM businesses WHERE owner_id = ?').bind(user.id).first<number>('n')) ?? 0
  if (count + DEMO_BUSINESSES.length > MAX_BUSINESSES) {
    fail(409, `Para cargar los ${DEMO_BUSINESSES.length} comercios de ejemplo necesitas tener ${MAX_BUSINESSES - DEMO_BUSINESSES.length} negocios o menos.`)
  }

  const now = Date.now()
  const rand = seeded(20261201 + count)
  const created: { id: string; name: string; slug: string }[] = []
  let firstProgram: { id: string } | null = null

  for (const seed of DEMO_BUSINESSES) {
    const id = crypto.randomUUID()
    // Si el enlace ya existe (otra persona cargó la demo), se le agrega un número.
    let slug = ''
    for (let attempt = 0; attempt < 5 && !slug; attempt++) {
      const candidate = attempt === 0 ? slugify(seed.name) : `${slugify(seed.name)}-${Math.floor(100 + Math.random() * 900)}`
      const { meta } = await db
        .prepare('INSERT INTO businesses (id, owner_id, name, slug, category) VALUES (?, ?, ?, ?, ?) ON CONFLICT (slug) DO NOTHING')
        .bind(id, user.id, seed.name, candidate, seed.category)
        .run()
      if (meta.changes) slug = candidate
    }
    if (!slug) fail(409, 'No pudimos crear los comercios de ejemplo. Intenta de nuevo.')
    created.push({ id, name: seed.name, slug })

    const stmts: Stmt[] = []
    for (const p of seed.programs) {
      const programId = crypto.randomUUID()
      firstProgram ??= { id: programId }
      stmts.push(
        db
          .prepare(
            `INSERT INTO programs (id, business_id, type, name, color, reward, stamps_goal, points_per_100, reward_points, cashback_bp)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(programId, id, p.type, p.name, p.color, p.reward ?? null, p.stamps_goal ?? null, p.points_per_100 ?? null, p.reward_points ?? null, p.cashback_bp ?? null),
      )
      // Clientes con su historial de las últimas semanas.
      const howMany = p.type === 'giftcard' ? 3 : 8
      for (let i = 0; i < howMany; i++) {
        const name = CUSTOMERS[(i + seed.name.length) % CUSTOMERS.length]
        const phone = `+5049999${String(10 + i).padStart(2, '0')}${String(Math.floor(rand() * 100)).padStart(2, '0')}`
        stmts.push(...demoCard(db, programId, p, name, phone, now, rand, user.id))
      }
    }
    for (const promo of seed.promotions) {
      const ends = promo.days ? new Date(now + promo.days * DAY).toISOString().slice(0, 10) : null
      stmts.push(
        db.prepare('INSERT INTO promotions (id, business_id, title, body, ends_on) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), id, promo.title, promo.body, ends),
      )
    }
    await db.batch(stmts)
  }

  // La tarjeta del propio usuario como cliente (pestaña Tarjetas): 5 de 8 sellos en Café La Ceiba.
  if (firstProgram) {
    const program = DEMO_BUSINESSES[0].programs[0]
    const name = user.full_name || 'Cliente de prueba'
    const phone = `+5049999${String(90 + (count % 10)).padStart(2, '0')}00`
    await db.batch(demoCard(db, firstProgram.id, program, name, phone, now, () => 0.6, user.id, user.id))
  }

  return c.json({ businesses: created }, 201)
})

/** Una tarjeta con su alta y sus movimientos (sellos, compras, canjes) en fechas de los últimos 40 días. */
function demoCard(
  db: D1Database,
  programId: string,
  p: ProgramSeed,
  name: string,
  phone: string,
  now: number,
  rand: () => number,
  byUser: string,
  ownerId: string | null = null,
): Stmt[] {
  const id = randomCardId()
  const start = now - Math.floor(10 + rand() * 30) * DAY
  const moves: { kind: string; stamps?: number; rewards?: number; points?: number; cents?: number; purchase?: number; at: number }[] = []
  let stamps = 0
  let rewards = 0
  let points = 0
  let balance = 0
  let at = start
  const step = () => (at = Math.min(now - 3600_000, at + Math.floor(1 + rand() * 4) * DAY))

  if (p.type === 'giftcard') {
    balance = [50_000, 30_000, 100_000][Math.floor(rand() * 3)]
    moves.push({ kind: 'alta', cents: balance, at })
    const spent = Math.floor(rand() * 3) * 10_000
    if (spent) {
      balance -= spent
      moves.push({ kind: 'uso', cents: -spent, at: step() })
    }
  } else {
    moves.push({ kind: 'alta', at })
    const visits = 2 + Math.floor(rand() * 9)
    for (let v = 0; v < visits; v++) {
      if (p.type === 'sellos') {
        stamps += 1
        let won = 0
        if (stamps >= p.stamps_goal!) {
          stamps = 0
          won = 1
          rewards += 1
        }
        moves.push({ kind: 'sello', stamps: 1, rewards: won, at: step() })
      } else {
        const purchase = (8 + Math.floor(rand() * 40)) * 1000 // L 80 a L 480
        if (p.type === 'puntos') {
          const earned = Math.floor((purchase * p.points_per_100!) / 10_000)
          points += earned
          moves.push({ kind: 'compra', points: earned, purchase, at: step() })
        } else {
          const earned = Math.floor((purchase * p.cashback_bp!) / 10_000)
          balance += earned
          moves.push({ kind: 'compra', cents: earned, purchase, at: step() })
        }
      }
    }
  }

  const stmts: Stmt[] = [
    db
      .prepare(
        `INSERT INTO cards (id, program_id, customer_name, phone, stamps, rewards, points, balance_cents, apple_token, created_at, updated_at, user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (program_id, phone) DO NOTHING`,
      )
      .bind(id, programId, name, phone, stamps, rewards, points, balance, randomToken(), new Date(start).toISOString(), now, ownerId),
  ]
  for (const m of moves) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO movements (id, card_id, kind, stamps, rewards, points, cents, purchase_cents, by_user, created_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM cards WHERE id = ?)`,
        )
        .bind(crypto.randomUUID(), id, m.kind, m.stamps ?? 0, m.rewards ?? 0, m.points ?? 0, m.cents ?? 0, m.purchase ?? null, byUser, new Date(m.at).toISOString(), id),
    )
  }
  return stmts
}
