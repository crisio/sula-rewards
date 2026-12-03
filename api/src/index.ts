import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import type { AppEnv } from './env'
import { authRoutes, meRoutes, requireUser } from './auth'
import { businessRoutes } from './businesses'
import { programRoutes } from './programs'
import { cardRoutes } from './cards'
import { publicRoutes } from './public'
import { appleRoutes } from './apple'
import { oauthRoutes } from './oauth'
import { walletRoutes } from './wallet'
import { promotionRoutes } from './promotions'
import { demoRoutes } from './demo'
import { demoOpenRoutes } from './demoOpen'
import { dashboardRoutes } from './dashboard'
import { adminRoutes } from './admin'
import { businessGameRoutes, cardPrizeRoutes, gameRoutes, publicGameRoutes } from './games'
import { assistantRoutes } from './assistant'
import { mcpKeyRoutes, mcpRoutes } from './mcp'
import { registerApp } from './internal'
import { billeteraCajaRoutes, billeteraRoutes } from './billetera'

const app = new Hono<AppEnv>()

app.use('*', async (c, next) => {
  const allowed = c.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
  return cors({
    origin: (origin) => (allowed.includes(origin) ? origin : null),
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowHeaders: ['Authorization', 'Content-Type'],
    maxAge: 86400,
  })(c, next)
})

app.get('/', (c) => c.json({ name: 'sula-rewards-api', ok: true }))

// Sin AUTH_SECRET no hay forma segura de firmar los códigos de acceso: mejor no arrancar.
app.use('*', async (c, next) => {
  if ((c.env.AUTH_SECRET ?? '').length < 32) {
    console.error('AUTH_SECRET falta o es muy corto (mínimo 32 caracteres)')
    return c.json({ error: 'El servidor no está configurado todavía.' }, 503)
  }
  await next()
})

app.route('/auth', authRoutes)
app.route('/auth', oauthRoutes)
app.route('/public', publicRoutes)
// La ruleta y las rifas que ve el cliente en su tarjeta (src/games.ts).
app.route('/public', publicGameRoutes)
app.route('/apple', appleRoutes)
// MCP para Claude: la llave va en la URL (src/mcp.ts).
app.route('/mcp', mcpRoutes)

// El panel del comercio y la cartera del cliente: todo con sesión.
app.use('/me', requireUser)
app.use('/me/*', requireUser)
app.use('/assistant', requireUser)
app.use('/businesses', requireUser)
app.use('/businesses/*', requireUser)
app.use('/programs/*', requireUser)
app.use('/cards/*', requireUser)
app.use('/wallet', requireUser)
app.use('/wallet/*', requireUser)
app.use('/promotions/*', requireUser)
app.use('/games/*', requireUser)
app.use('/admin', requireUser)
app.use('/admin/*', requireUser)
// La demo abierta (src/demoOpen.ts) entra sin sesión a /demo/session y /demo/info.
app.use('/demo/seed', requireUser)
app.use('/demo/reset', requireUser)
app.route('/me/mcp', mcpKeyRoutes)
// La billetera del cliente y el cobro con ella en caja (src/billetera.ts): solo con WALLET_ENABLED.
app.route('/me/wallet', billeteraRoutes)
app.route('/me', meRoutes)
app.route('/assistant', assistantRoutes)
app.route('/businesses', businessRoutes)
app.route('/businesses', dashboardRoutes)
app.route('/businesses', businessGameRoutes)
app.route('/businesses', billeteraCajaRoutes)
app.route('/games', gameRoutes)
app.route('/programs', programRoutes)
app.route('/cards', cardRoutes)
app.route('/cards', cardPrizeRoutes)
app.route('/wallet', walletRoutes)
app.route('/promotions', promotionRoutes)
app.route('/demo', demoRoutes)
app.route('/demo', demoOpenRoutes)
// Back office de toda la red (src/admin.ts): solo operadores.
app.route('/admin', adminRoutes)

app.notFound((c) => c.json({ error: 'No encontrado' }, 404))

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status)
  console.error(err)
  return c.json({ error: 'Algo salió mal. Intenta de nuevo.' }, 500)
})

registerApp(app)

export default app
