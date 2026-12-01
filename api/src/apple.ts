import { Hono } from 'hono'
import { strToU8, zipSync } from 'fflate'
import type { AppEnv, Business, Card, Env, Program } from './env'
import { safeEqual } from './crypto'
import { signDetached } from './der'
import { programIcon, programLogo, programStrip } from './images'
import { cardDesign, mix } from './cardDesign'
import { blobBytes } from './logo'
import { formatCardId, headline, lempiras, status } from './rules'

// Apple Wallet: el pase (.pkpass) de cada tarjeta y el servicio web con el que el iPhone pregunta si cambió.
// Formato: https://developer.apple.com/documentation/walletpasses — configuración en docs/wallet.md.

export const appleConfigured = (env: Env) =>
  Boolean(env.APPLE_PASS_TYPE_ID && env.APPLE_TEAM_ID && env.APPLE_PASS_CERT && env.APPLE_PASS_KEY && env.APPLE_WWDR_CERT)

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`

/** Enlace a la página de la tarjeta en la app (GitHub Pages). */
export const cardUrl = (env: Env, cardId: string) => new URL(`tarjeta/${cardId}`, env.APP_URL).toString()

/** Los campos grandes del pase según el tipo, como en la tarjeta de ITALO Club: «SELLOS 1 de 5» y «Faltan 4». */
function passFields(program: Program, card: Card) {
  const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
  switch (program.type) {
    case 'sellos': {
      const value = `${card.stamps} de ${program.stamps_goal}`
      const left = (program.stamps_goal ?? 0) - card.stamps
      // Sin campo grande: Wallet lo escribe encima de la tira, con su tamaño y su color, y tapaba los sellos. El
      // número va arriba («SELLOS 6 de 8») y los sellos usan todo el ancho.
      return {
        header: { label: 'SELLOS', value },
        primary: null,
        goal: { label: 'PARA TU PREMIO', value: card.rewards > 0 ? '¡Ya lo ganaste!' : `Faltan ${left}` },
      }
    }
    case 'puntos': {
      const value = card.points.toLocaleString('en-US')
      const left = (program.reward_points ?? 0) - card.points
      return {
        header: { label: 'PUNTOS', value },
        primary: { label: 'puntos', value },
        goal: { label: 'PARA TU PREMIO', value: left <= 0 ? '¡Ya puedes canjear!' : `Faltan ${plural(left, 'punto', 'puntos')}` },
      }
    }
    case 'cashback':
    case 'giftcard': {
      const head = headline(program, card)
      return { header: { label: 'SALDO', value: head.value }, primary: { label: head.label.toLowerCase(), value: lempiras(card.balance_cents) }, goal: null }
    }
  }
}

export function passJson(env: Env, apiOrigin: string, card: Card, program: Program, business: Business) {
  const url = cardUrl(env, card.id)
  const design = cardDesign(program)
  const fields = passFields(program, card)
  // El texto junto al logo: el que eligió el comercio («CLUB»), ninguno si subió su logo horizontal, o su nombre.
  const logoText = design.logoText ?? (business.wordmark_version ? '' : business.name)
  return {
    formatVersion: 1,
    passTypeIdentifier: env.APPLE_PASS_TYPE_ID,
    teamIdentifier: env.APPLE_TEAM_ID,
    serialNumber: card.id,
    authenticationToken: card.apple_token,
    // El iPhone le agrega «v1/devices/…» y «v1/passes/…» (rutas de appleRoutes).
    webServiceURL: `${apiOrigin}/apple/`,
    organizationName: business.name,
    description: `${program.name} de ${business.name}`,
    ...(logoText && { logoText }),
    backgroundColor: rgb(program.color),
    foregroundColor: rgb(design.textColor),
    // Las etiquetas, un poco más suaves que los valores.
    labelColor: rgb(mix(design.textColor, program.color, 0.28)),
    storeCard: {
      headerFields: [{ key: 'valor', ...fields.header, changeMessage: `${program.name}: %@` }],
      ...(fields.primary && { primaryFields: [{ key: 'grande', ...fields.primary }] }),
      secondaryFields: [
        { key: 'cliente', label: design.memberLabel.toUpperCase(), value: card.customer_name.split(' ')[0] || card.customer_name },
        ...(fields.goal ? [{ key: 'meta', ...fields.goal, textAlignment: 'PKTextAlignmentRight' }] : []),
      ],
      backFields: [
        { key: 'estado', label: program.name, value: status(program, card) },
        ...(program.reward ? [{ key: 'premio', label: 'Premio', value: program.reward }] : []),
        { key: 'nombre', label: design.memberLabel, value: card.customer_name },
        { key: 'codigo', label: 'Código de la tarjeta', value: formatCardId(card.id) },
        { key: 'web', label: 'Tu tarjeta en la web', value: url, attributedValue: `<a href="${url}">Abrir mi tarjeta</a>` },
        { key: 'comercio', label: business.name, value: `${business.city}, Honduras` },
      ],
    },
    barcodes: [{ format: 'PKBarcodeFormatQR', message: card.id, messageEncoding: 'iso-8859-1', altText: formatCardId(card.id) }],
  }
}

/** logo.png del pase: el logo horizontal del negocio, su logo cuadrado o, si no tiene, el ícono del programa. */
async function passLogo(env: Env, program: Program, business: Business): Promise<Record<string, Uint8Array>> {
  if (business.wordmark_version) {
    const row = await env.DB.prepare('SELECT pass_1x, pass_2x, pass_3x FROM business_wordmarks WHERE business_id = ?')
      .bind(business.id)
      .first<{ pass_1x: unknown; pass_2x: unknown; pass_3x: unknown }>()
    if (row) return { 'logo.png': blobBytes(row.pass_1x), 'logo@2x.png': blobBytes(row.pass_2x), 'logo@3x.png': blobBytes(row.pass_3x) }
  }
  if (business.logo_version) {
    const row = await env.DB.prepare('SELECT pass_1x, pass_2x, pass_3x FROM business_logos WHERE business_id = ?')
      .bind(business.id)
      .first<{ pass_1x: unknown; pass_2x: unknown; pass_3x: unknown }>()
    if (row) return { 'logo.png': blobBytes(row.pass_1x), 'logo@2x.png': blobBytes(row.pass_2x), 'logo@3x.png': blobBytes(row.pass_3x) }
  }
  return {
    'logo.png': programLogo(program.type, program.color, 30),
    'logo@2x.png': programLogo(program.type, program.color, 60),
    'logo@3x.png': programLogo(program.type, program.color, 90),
  }
}

const toHex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

/**
 * Cuándo cambió el diseño de todos los pases (ms). Un pase guardado antes se considera cambiado desde aquí, así el
 * iPhone baja la versión nueva aunque la tarjeta no haya tenido movimientos. Al cambiar el pase, sube esta fecha.
 */
export const PASS_LAYOUT_AT = Date.UTC(2026, 11, 1, 21, 0)

/** La última vez que cambió el pase de esta tarjeta (su último movimiento o el último cambio de diseño). */
export const passUpdatedAt = (card: Pick<Card, 'updated_at'>) => Math.max(card.updated_at, PASS_LAYOUT_AT)

/** El .pkpass: un zip con pass.json, las imágenes, manifest.json (SHA-1 de cada archivo) y su firma. */
export async function buildPkpass(env: Env, apiOrigin: string, card: Card, program: Program, business: Business) {
  const files: Record<string, Uint8Array> = {
    'pass.json': strToU8(JSON.stringify(passJson(env, apiOrigin, card, program, business))),
    'icon.png': programIcon(program.color, 29),
    'icon@2x.png': programIcon(program.color, 58),
    'icon@3x.png': programIcon(program.color, 87),
    // Como en la web: el logo del negocio (o el ícono del programa en un cuadro blanco) de 30 puntos, junto a su nombre.
    ...(await passLogo(env, program, business)),
  }
  // En la storeCard la tira mide 375×144 puntos; con otra proporción Wallet la agranda y recorta los lados.
  for (const scale of [1, 2, 3]) {
    const strip = programStrip(program, card, scale, 144, 0)
    if (strip) files[scale === 1 ? 'strip.png' : `strip@${scale}x.png`] = strip
  }
  const manifest: Record<string, string> = {}
  for (const [name, data] of Object.entries(files)) manifest[name] = toHex(await crypto.subtle.digest('SHA-1', data))
  files['manifest.json'] = strToU8(JSON.stringify(manifest))
  files['signature'] = await signDetached(files['manifest.json'], env.APPLE_PASS_CERT!, env.APPLE_PASS_KEY!, env.APPLE_WWDR_CERT!)
  // Los PNG ya vienen comprimidos: se guardan tal cual (comprimirlos otra vez solo gasta CPU).
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, data]) => [name, name.endsWith('.png') ? [data, { level: 0 }] : data])))
}

export function pkpassResponse(pass: Uint8Array, card: Card) {
  return new Response(pass, {
    headers: {
      'Content-Type': 'application/vnd.apple.pkpass',
      'Content-Disposition': `attachment; filename="tarjeta-${card.id}.pkpass"`,
      'Last-Modified': new Date(passUpdatedAt(card)).toUTCString(),
      'Cache-Control': 'no-store',
    },
  })
}

// Servicio web de Apple Wallet. El iPhone se registra al guardar el pase y pide la versión nueva cuando el
// usuario actualiza (o, cuando haya push por APNs, al recibir el aviso; ver docs/wallet.md).
export const appleRoutes = new Hono<AppEnv>()

async function authorizedCard(env: Env, passType: string, serial: string, header: string | undefined) {
  if (!appleConfigured(env) || passType !== env.APPLE_PASS_TYPE_ID) return null
  const token = header?.match(/^ApplePass (.+)$/)?.[1]
  const card = token ? await env.DB.prepare('SELECT * FROM cards WHERE id = ?').bind(serial).first<Card>() : null
  return card && safeEqual(card.apple_token, token!) ? card : null
}

appleRoutes.post('/v1/devices/:device/registrations/:passType/:serial', async (c) => {
  const card = await authorizedCard(c.env, c.req.param('passType'), c.req.param('serial'), c.req.header('Authorization'))
  if (!card) return c.body(null, 401)
  const { pushToken } = await c.req.json<{ pushToken?: string }>().catch(() => ({ pushToken: undefined }))
  if (!pushToken) return c.body(null, 400)
  const device = c.req.param('device')
  const existed = await c.env.DB.prepare('SELECT 1 FROM apple_registrations WHERE device_id = ? AND card_id = ?').bind(device, card.id).first()
  await c.env.DB.prepare(
    `INSERT INTO apple_registrations (device_id, card_id, push_token) VALUES (?1, ?2, ?3)
     ON CONFLICT (device_id, card_id) DO UPDATE SET push_token = ?3`,
  )
    .bind(device, card.id, pushToken)
    .run()
  // 201 = registro nuevo; 200 = ya estaba
  return c.body(null, existed ? 200 : 201)
})

appleRoutes.delete('/v1/devices/:device/registrations/:passType/:serial', async (c) => {
  const card = await authorizedCard(c.env, c.req.param('passType'), c.req.param('serial'), c.req.header('Authorization'))
  if (!card) return c.body(null, 401)
  await c.env.DB.prepare('DELETE FROM apple_registrations WHERE device_id = ? AND card_id = ?').bind(c.req.param('device'), card.id).run()
  return c.body(null, 200)
})

// ¿Qué pases de este teléfono cambiaron desde la última vez? (el «tag» es el updated_at más reciente, en ms)
appleRoutes.get('/v1/devices/:device/registrations/:passType', async (c) => {
  if (!appleConfigured(c.env) || c.req.param('passType') !== c.env.APPLE_PASS_TYPE_ID) return c.body(null, 404)
  const since = Number(c.req.query('passesUpdatedSince') ?? 0) || 0
  const { results } = await c.env.DB.prepare(
    `SELECT k.id, MAX(k.updated_at, ?2) AS updated_at FROM apple_registrations r JOIN cards k ON k.id = r.card_id
     WHERE r.device_id = ?1 AND MAX(k.updated_at, ?2) > ?3`,
  )
    .bind(c.req.param('device'), PASS_LAYOUT_AT, since)
    .all<{ id: string; updated_at: number }>()
  if (!results.length) return c.body(null, 204)
  return c.json({ serialNumbers: results.map((r) => r.id), lastUpdated: String(Math.max(...results.map((r) => r.updated_at))) })
})

appleRoutes.get('/v1/passes/:passType/:serial', async (c) => {
  const card = await authorizedCard(c.env, c.req.param('passType'), c.req.param('serial'), c.req.header('Authorization'))
  if (!card) return c.body(null, 401)
  const since = Date.parse(c.req.header('If-Modified-Since') ?? '')
  // Last-Modified va en segundos: se compara contra el segundo del último cambio.
  if (since && Math.floor(passUpdatedAt(card) / 1000) * 1000 <= since) return c.body(null, 304)
  const program = await c.env.DB.prepare('SELECT * FROM programs WHERE id = ?').bind(card.program_id).first<Program>()
  const business = await c.env.DB.prepare('SELECT * FROM businesses WHERE id = ?').bind(program!.business_id).first<Business>()
  return pkpassResponse(await buildPkpass(c.env, new URL(c.req.url).origin, card, program!, business!), card)
})

// Errores que reporta Wallet. Se guardan los últimos 200 en apple_logs para revisarlos desde la base.
appleRoutes.post('/v1/log', async (c) => {
  const { logs } = await c.req.json<{ logs?: unknown[] }>().catch(() => ({ logs: [] as unknown[] }))
  const lines = (Array.isArray(logs) ? logs : []).slice(0, 20).map((line) => String(line).slice(0, 500))
  for (const line of lines) console.log('[Apple Wallet]', line)
  if (lines.length) {
    await c.env.DB.batch([
      ...lines.map((line) => c.env.DB.prepare('INSERT INTO apple_logs (message) VALUES (?)').bind(line)),
      c.env.DB.prepare('DELETE FROM apple_logs WHERE id <= (SELECT MAX(id) FROM apple_logs) - 200'),
    ])
  }
  return c.body(null, 200)
})
